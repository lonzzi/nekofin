import { storage } from '@/lib/storage';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { getNetworkStateAsync } from 'expo-network';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { captureAxiosDiagnostics } from './axiosDiagnostics';
import { readDiagnosticEnvironment } from './diagnosticEnvironment';
import { formatDiagnosticReport, sanitizeDiagnosticData } from './diagnosticReport';
import { readNativePerformanceSnapshot } from './nativePerformance';
import {
  clearStoredPerformanceLogs,
  loadStoredPerformanceLogs,
  saveStoredPerformanceLogs,
} from './performanceLogStorage';
import {
  createRingBuffer,
  formatRouteTarget,
  PerformanceEvent,
  PerformanceEventStatus,
  PerformanceEventType,
  PerformanceSample,
  PerformanceSummary,
  sanitizeNetworkUrl,
  summarizePerformanceSamples,
} from './performanceMetrics';
import { usePerformanceDiagnosticsUnlock } from './usePerformanceDiagnosticsUnlock';

export type PerformanceMonitorSettings = {
  enabled: boolean;
  networkCaptureEnabled: boolean;
  overlayVisible: boolean;
  persistentLogsEnabled: boolean;
  sampleIntervalMs: number;
  slowTraceThresholdMs: number;
};

type PerformanceMonitorSnapshot = {
  events: PerformanceEvent[];
  latestSample?: PerformanceSample;
  samples: PerformanceSample[];
  summary: PerformanceSummary;
};

type TraceHandle = {
  end: (status?: PerformanceEventStatus, detail?: string) => void;
  id: string;
};

type PerformanceMonitorContextValue = {
  beginTrace: (name: string, type?: PerformanceEventType, detail?: string) => TraceHandle;
  clear: () => void;
  exportText: () => string;
  mark: (name: string, detail?: string) => void;
  onRouteChanged: (routeKey: string) => void;
  recordEvent: (event: Omit<PerformanceEvent, 'id' | 'timestamp'>) => void;
  settings: PerformanceMonitorSettings;
  snapshot: PerformanceMonitorSnapshot;
  traceNativeTransitionCancel: (target: string) => void;
  traceNativeTransitionEnd: (target: string, closing: boolean) => void;
  traceNativeTransitionStart: (target: string, closing: boolean) => void;
  traceNavigation: (action: string, target: unknown) => void;
  updateSettings: (patch: Partial<PerformanceMonitorSettings>) => void;
};

type PerformanceMonitorActionsContextValue = Omit<
  PerformanceMonitorContextValue,
  'settings' | 'snapshot'
>;

type ActiveTrace = {
  detail?: string;
  name: string;
  startedAt: number;
  type: PerformanceEventType;
};

type PendingNavigationTrace = {
  id: string;
  startedAt: number;
  target: string;
};

type NativeTransitionTrace = {
  closing: boolean;
  startedAt: number;
  target: string;
};

const STORAGE_KEY = 'performanceMonitor.settings.v1';
const SAMPLE_BUFFER_SIZE = 300;
const EVENT_BUFFER_SIZE = 600;
const LOG_PERSIST_THROTTLE_MS = 5000;
const DEFAULT_SETTINGS: PerformanceMonitorSettings = {
  enabled: false,
  networkCaptureEnabled: true,
  overlayVisible: false,
  persistentLogsEnabled: true,
  sampleIntervalMs: 1000,
  slowTraceThresholdMs: 700,
};

const EMPTY_SUMMARY = summarizePerformanceSamples([]);
const LOCKED_SETTINGS: PerformanceMonitorSettings = {
  ...DEFAULT_SETTINGS,
  enabled: false,
  networkCaptureEnabled: false,
  overlayVisible: false,
  persistentLogsEnabled: false,
};
// Keep high-frequency sample snapshots out of route/action subscribers.
export const PerformanceMonitorActionsContext =
  createContext<PerformanceMonitorActionsContextValue | null>(null);
export const PerformanceMonitorSettingsContext = createContext<PerformanceMonitorSettings | null>(
  null,
);
const PerformanceMonitorSnapshotContext = createContext<PerformanceMonitorSnapshot | null>(null);

function now() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function loadSettings() {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return DEFAULT_SETTINGS;

  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as PerformanceMonitorSettings;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function getJsHeapMB() {
  const memory = (globalThis.performance as { memory?: { usedJSHeapSize?: number } } | undefined)
    ?.memory;
  if (typeof memory?.usedJSHeapSize === 'number') {
    return memory.usedJSHeapSize / 1024 / 1024;
  }

  const hermesRuntime = (
    globalThis as {
      HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> };
    }
  ).HermesInternal;
  const runtimeProperties = hermesRuntime?.getRuntimeProperties?.();
  const heapSize = runtimeProperties?.['JS VM Heap Size'] ?? runtimeProperties?.['Heap Size'];

  return typeof heapSize === 'number' ? heapSize / 1024 / 1024 : undefined;
}

function getFetchInputMethod(input: RequestInfo | URL, init?: RequestInit) {
  if (init?.method) return init.method;
  if (typeof input === 'object' && input && 'method' in input) {
    return String((input as Request).method);
  }
  return 'GET';
}

function getFetchInputUrl(input: RequestInfo | URL) {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  if (typeof input === 'object' && input && 'url' in input) {
    return String((input as Request).url);
  }
  return 'unknown';
}

function makeEventId(prefix: PerformanceEventType) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function getNativeTransitionKey(target: string, closing: boolean) {
  return `${target}:${closing ? 'closing' : 'opening'}`;
}

export function PerformanceMonitorProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const { isUnlocked } = usePerformanceDiagnosticsUnlock();
  const storedLogs = useMemo(() => {
    const logs = loadStoredPerformanceLogs();
    return {
      ...logs,
      events: logs.events.slice(-EVENT_BUFFER_SIZE),
      samples: logs.samples.slice(-SAMPLE_BUFFER_SIZE),
    };
  }, []);
  const [settings, setSettings] = useState(loadSettings);
  const effectiveSettings = isUnlocked ? settings : LOCKED_SETTINGS;
  const captureSettingsRef = useRef(effectiveSettings);
  useLayoutEffect(() => {
    captureSettingsRef.current = effectiveSettings;
  }, [effectiveSettings]);
  const sampleBufferRef = useRef(createRingBuffer<PerformanceSample>(SAMPLE_BUFFER_SIZE));
  const eventBufferRef = useRef(createRingBuffer<PerformanceEvent>(EVENT_BUFFER_SIZE));
  const didHydrateStoredLogsRef = useRef(false);
  const activeTracesRef = useRef(new Map<string, ActiveTrace>());
  const pendingNavigationRef = useRef<PendingNavigationTrace | null>(null);
  const nativeTransitionsRef = useRef(new Map<string, NativeTransitionTrace>());
  const sampleIdRef = useRef((storedLogs.samples[storedLogs.samples.length - 1]?.id ?? -1) + 1);
  const lastLogPersistedAtRef = useRef(0);
  const [snapshot, setSnapshot] = useState<PerformanceMonitorSnapshot>(() => ({
    events: storedLogs.events,
    latestSample: storedLogs.samples[storedLogs.samples.length - 1],
    samples: storedLogs.samples,
    summary: summarizePerformanceSamples(storedLogs.samples),
  }));

  if (!didHydrateStoredLogsRef.current) {
    storedLogs.samples.forEach((sample) => sampleBufferRef.current.push(sample));
    storedLogs.events.forEach((event) => eventBufferRef.current.push(event));
    didHydrateStoredLogsRef.current = true;
  }

  useEffect(() => {
    storage.set(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const persistLogs = useCallback((force = false) => {
    if (!captureSettingsRef.current.enabled || !captureSettingsRef.current.persistentLogsEnabled)
      return;

    const timestamp = Date.now();
    if (!force && timestamp - lastLogPersistedAtRef.current < LOG_PERSIST_THROTTLE_MS) return;

    lastLogPersistedAtRef.current = timestamp;
    try {
      saveStoredPerformanceLogs({
        events: eventBufferRef.current.toArray(),
        samples: sampleBufferRef.current.toArray(),
      });
    } catch {
      // Diagnostic storage must not interrupt playback when the disk is full.
    }
  }, []);

  const recordEvent = useCallback(
    (event: Omit<PerformanceEvent, 'id' | 'timestamp'>) => {
      if (!captureSettingsRef.current.enabled) return;
      eventBufferRef.current.push({
        ...(sanitizeDiagnosticData(event) as typeof event),
        id: makeEventId(event.type),
        timestamp: Date.now(),
      });
      persistLogs(
        event.status === 'error' || (event.type === 'playback' && event.name !== 'player.snapshot'),
      );
    },
    [persistLogs],
  );

  const mark = useCallback(
    (name: string, detail?: string) => {
      recordEvent({ detail, name, status: 'ok', type: 'mark' });
    },
    [recordEvent],
  );

  const beginTrace = useCallback(
    (name: string, type: PerformanceEventType = 'trace', detail?: string): TraceHandle => {
      const id = makeEventId(type);
      if (!captureSettingsRef.current.enabled) {
        return { end: () => undefined, id };
      }

      activeTracesRef.current.set(id, {
        detail,
        name,
        startedAt: now(),
        type,
      });
      if (type === 'network') recordEvent({ name, detail, type, status: 'pending' });

      return {
        end: (status: PerformanceEventStatus = 'ok', endDetail?: string) => {
          const activeTrace = activeTracesRef.current.get(id);
          if (!activeTrace) return;

          activeTracesRef.current.delete(id);
          const durationMs = now() - activeTrace.startedAt;
          const resolvedStatus =
            status === 'ok' && durationMs >= effectiveSettings.slowTraceThresholdMs
              ? 'slow'
              : status;

          recordEvent({
            detail: endDetail ?? activeTrace.detail,
            durationMs,
            name: activeTrace.name,
            status: resolvedStatus,
            type: activeTrace.type,
          });
        },
        id,
      };
    },
    [effectiveSettings.slowTraceThresholdMs, recordEvent],
  );

  const traceNavigation = useCallback(
    (action: string, target: unknown) => {
      if (!effectiveSettings.enabled) return;

      const routeTarget = formatRouteTarget(target);
      recordEvent({
        detail: routeTarget,
        name: `navigation requested ${action}`,
        status: 'pending',
        type: 'navigation',
      });
      const trace = beginTrace(`${action} ${routeTarget}`, 'navigation');
      pendingNavigationRef.current = {
        id: trace.id,
        startedAt: now(),
        target: routeTarget,
      };

      setTimeout(
        () => {
          const pending = pendingNavigationRef.current;
          if (pending?.id !== trace.id) return;

          pendingNavigationRef.current = null;
          trace.end('slow', `No route change observed for ${routeTarget}`);
        },
        Math.max(2500, effectiveSettings.slowTraceThresholdMs * 3),
      );
    },
    [beginTrace, effectiveSettings.enabled, effectiveSettings.slowTraceThresholdMs, recordEvent],
  );

  const onRouteChanged = useCallback(
    (routeKey: string) => {
      if (!effectiveSettings.enabled) return;

      const pending = pendingNavigationRef.current;
      if (!pending) {
        recordEvent({
          detail: routeKey,
          name: 'untraced route changed',
          status: 'ok',
          type: 'navigation',
        });
        return;
      }

      pendingNavigationRef.current = null;
      const activeTrace = activeTracesRef.current.get(pending.id);
      if (!activeTrace) return;

      const routeChangedAt = now();
      const routeCommitMs = routeChangedAt - pending.startedAt;
      const commitStatus = routeCommitMs >= effectiveSettings.slowTraceThresholdMs ? 'slow' : 'ok';
      recordEvent({
        detail: `${pending.target} -> ${routeKey}`,
        durationMs: routeCommitMs,
        name: `route commit ${activeTrace.name}`,
        status: commitStatus,
        type: 'navigation',
      });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const routeSettledAt = now();
          const settleMs = routeSettledAt - routeChangedAt;
          const totalMs = routeSettledAt - pending.startedAt;
          activeTracesRef.current.delete(pending.id);
          recordEvent({
            detail: `${pending.target} -> ${routeKey} · total ${Math.round(totalMs)}ms`,
            durationMs: settleMs,
            name: `route settled ${activeTrace.name}`,
            status: settleMs >= effectiveSettings.slowTraceThresholdMs ? 'slow' : 'ok',
            type: 'navigation',
          });
        });
      });
    },
    [effectiveSettings.enabled, effectiveSettings.slowTraceThresholdMs, recordEvent],
  );

  const traceNativeTransitionStart = useCallback(
    (target: string, closing: boolean) => {
      if (!effectiveSettings.enabled) return;

      recordEvent({
        detail: target,
        name: `native ${closing ? 'pop' : 'push'} transition start`,
        status: 'pending',
        type: 'navigation',
      });
      nativeTransitionsRef.current.set(getNativeTransitionKey(target, closing), {
        closing,
        startedAt: now(),
        target,
      });
    },
    [effectiveSettings.enabled, recordEvent],
  );

  const traceNativeTransitionEnd = useCallback(
    (target: string, closing: boolean) => {
      if (!effectiveSettings.enabled) return;

      const key = getNativeTransitionKey(target, closing);
      const transition = nativeTransitionsRef.current.get(key);
      if (!transition) return;

      nativeTransitionsRef.current.delete(key);
      const durationMs = now() - transition.startedAt;
      recordEvent({
        detail: transition.target,
        durationMs,
        name: `native ${transition.closing ? 'pop' : 'push'} transition`,
        status: durationMs >= effectiveSettings.slowTraceThresholdMs ? 'slow' : 'ok',
        type: 'navigation',
      });
    },
    [effectiveSettings.enabled, effectiveSettings.slowTraceThresholdMs, recordEvent],
  );

  const traceNativeTransitionCancel = useCallback((target: string) => {
    nativeTransitionsRef.current.delete(getNativeTransitionKey(target, true));
    nativeTransitionsRef.current.delete(getNativeTransitionKey(target, false));
  }, []);

  const clear = useCallback(() => {
    sampleBufferRef.current.clear();
    eventBufferRef.current.clear();
    activeTracesRef.current.clear();
    pendingNavigationRef.current = null;
    nativeTransitionsRef.current.clear();
    clearStoredPerformanceLogs();
    lastLogPersistedAtRef.current = 0;
    setSnapshot({
      events: [],
      samples: [],
      summary: EMPTY_SUMMARY,
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<PerformanceMonitorSettings>) => {
    setSettings((current) => {
      if (
        current.enabled &&
        current.persistentLogsEnabled &&
        (patch.enabled === false || patch.persistentLogsEnabled === false)
      ) {
        try {
          saveStoredPerformanceLogs({
            events: eventBufferRef.current.toArray(),
            samples: sampleBufferRef.current.toArray(),
          });
        } catch {
          /* In-memory records can still be exported. */
        }
        lastLogPersistedAtRef.current = Date.now();
      }

      return { ...current, ...patch };
    });
  }, []);

  const exportText = useCallback(() => {
    const samples = sampleBufferRef.current.toArray();
    const events = eventBufferRef.current.toArray();
    return formatDiagnosticReport({
      events,
      generatedAt: new Date().toISOString(),
      environment: readDiagnosticEnvironment(),
      samples,
      settings: {
        ...effectiveSettings,
        eventLimit: EVENT_BUFFER_SIZE,
        sampleLimit: SAMPLE_BUFFER_SIZE,
      },
      pendingTraces: [...activeTracesRef.current.values()].map((trace) => ({
        ...trace,
        durationMs: now() - trace.startedAt,
      })),
    });
  }, [effectiveSettings]);

  useEffect(() => {
    if (!effectiveSettings.enabled) {
      activeTracesRef.current.clear();
      pendingNavigationRef.current = null;
      nativeTransitionsRef.current.clear();
      return;
    }
    recordEvent({
      name: 'diagnostics.capture.started',
      type: 'mark',
      status: 'ok',
      data: readDiagnosticEnvironment(),
    });
    let cancelled = false;
    const readNetwork = () => {
      void getNetworkStateAsync()
        .then((network) => {
          if (!cancelled)
            recordEvent({ name: 'diagnostics.network', type: 'mark', status: 'ok', data: network });
        })
        .catch((error) => {
          if (!cancelled)
            recordEvent({
              name: 'diagnostics.network.failed',
              type: 'mark',
              status: 'error',
              data: { error },
            });
        });
    };
    readNetwork();
    const listener = AppState.addEventListener('change', (state) => {
      recordEvent({ name: 'application.state', type: 'mark', status: 'ok', data: { state } });
      if (state !== 'active') persistLogs(true);
      else readNetwork();
    });
    return () => {
      cancelled = true;
      listener.remove();
      persistLogs(true);
    };
  }, [effectiveSettings.enabled, recordEvent, persistLogs]);

  useEffect(() => {
    if (!effectiveSettings.enabled) return;

    let rafId = 0;
    let frameCount = 0;
    let lastFrameAt = now();
    let maxFrameMs = 0;
    let lastSampleAt = now();
    let expectedSampleAt = lastSampleAt + effectiveSettings.sampleIntervalMs;
    let isRunning = true;

    readNativePerformanceSnapshot();

    const onFrame = (timestamp: number) => {
      if (!isRunning) return;

      const frameDelta = timestamp - lastFrameAt;
      if (frameDelta > maxFrameMs) maxFrameMs = frameDelta;
      lastFrameAt = timestamp;
      frameCount += 1;
      rafId = requestAnimationFrame(onFrame);
    };

    rafId = requestAnimationFrame(onFrame);

    const timer = setInterval(() => {
      const currentTime = now();
      const elapsedMs = Math.max(1, currentTime - lastSampleAt);
      const eventLoopLagMs = Math.max(0, currentTime - expectedSampleAt);
      const queryCache = queryClient.getQueryCache().getAll();
      const queryFetchingCount = queryCache.filter(
        (query) => query.state.fetchStatus === 'fetching',
      ).length;
      const queryStaleCount = queryCache.filter((query) => query.isStale()).length;
      const rafJsFps = Math.min(120, (frameCount / elapsedMs) * 1000);
      const nativeSnapshot = readNativePerformanceSnapshot();
      const sample: PerformanceSample = {
        activeTraceCount: activeTracesRef.current.size,
        cpuUsage: nativeSnapshot.cpuUsage,
        deviceCurrentRefreshRate: nativeSnapshot.currentRefreshRate,
        deviceMaxRefreshRate: nativeSnapshot.maxRefreshRate,
        eventLoopLagMs,
        id: sampleIdRef.current,
        jsFps: nativeSnapshot.jsFps ?? rafJsFps,
        maxFrameMs,
        memoryMB: nativeSnapshot.memoryMB,
        nativeMetricsAvailable: nativeSnapshot.available,
        nativeMetricsError: nativeSnapshot.error,
        networkPendingCount: Array.from(activeTracesRef.current.values()).filter(
          (trace) => trace.type === 'network',
        ).length,
        queryFetchingCount,
        queryStaleCount,
        queryTotalCount: queryCache.length,
        rafJsFps,
        timestamp: Date.now(),
        jsHeapMB: getJsHeapMB(),
        uiFps: nativeSnapshot.uiFps,
      };

      sampleIdRef.current += 1;
      sampleBufferRef.current.push(sample);

      const samples = sampleBufferRef.current.toArray();
      setSnapshot({
        events: eventBufferRef.current.toArray(),
        latestSample: sample,
        samples,
        summary: summarizePerformanceSamples(samples),
      });
      persistLogs();

      frameCount = 0;
      maxFrameMs = 0;
      lastSampleAt = currentTime;
      expectedSampleAt = currentTime + effectiveSettings.sampleIntervalMs;
    }, effectiveSettings.sampleIntervalMs);

    return () => {
      isRunning = false;
      cancelAnimationFrame(rafId);
      clearInterval(timer);
    };
  }, [effectiveSettings.enabled, effectiveSettings.sampleIntervalMs, persistLogs, queryClient]);

  useEffect(() => {
    if (!effectiveSettings.enabled || !effectiveSettings.networkCaptureEnabled) return;

    const originalFetch = globalThis.fetch;
    const stopAxiosCapture = captureAxiosDiagnostics(axios, (name) => beginTrace(name, 'network'));
    const monitoredFetch: typeof fetch = async (input, init) => {
      const method = getFetchInputMethod(input, init);
      const url = getFetchInputUrl(input);
      const trace = beginTrace(`${method} ${sanitizeNetworkUrl(url)}`, 'network');

      try {
        const response = await originalFetch(input, init);
        trace.end(response.ok ? 'ok' : 'error', `${response.status} ${sanitizeNetworkUrl(url)}`);
        return response;
      } catch (error) {
        trace.end('error', error instanceof Error ? error.message : sanitizeNetworkUrl(url));
        throw error;
      }
    };

    globalThis.fetch = monitoredFetch;

    return () => {
      stopAxiosCapture();
      if (globalThis.fetch === monitoredFetch) {
        globalThis.fetch = originalFetch;
      }
    };
  }, [beginTrace, effectiveSettings.enabled, effectiveSettings.networkCaptureEnabled]);

  const actionsValue = useMemo<PerformanceMonitorActionsContextValue>(
    () => ({
      beginTrace,
      clear,
      exportText,
      mark,
      onRouteChanged,
      recordEvent,
      traceNativeTransitionCancel,
      traceNativeTransitionEnd,
      traceNativeTransitionStart,
      traceNavigation,
      updateSettings,
    }),
    [
      beginTrace,
      clear,
      exportText,
      mark,
      onRouteChanged,
      recordEvent,
      traceNativeTransitionCancel,
      traceNativeTransitionEnd,
      traceNativeTransitionStart,
      traceNavigation,
      updateSettings,
    ],
  );

  return (
    <PerformanceMonitorActionsContext.Provider value={actionsValue}>
      <PerformanceMonitorSettingsContext.Provider value={effectiveSettings}>
        <PerformanceMonitorSnapshotContext.Provider value={snapshot}>
          {children}
        </PerformanceMonitorSnapshotContext.Provider>
      </PerformanceMonitorSettingsContext.Provider>
    </PerformanceMonitorActionsContext.Provider>
  );
}

export function PerformanceRouteObserver() {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const { onRouteChanged } = usePerformanceMonitorActions();
  const settings = usePerformanceMonitorSettings();
  const lastRouteKeyRef = useRef('');

  useEffect(() => {
    if (!settings.enabled) return;

    const paramKeys = Object.keys(params).sort();
    const routeKey = paramKeys.length > 0 ? `${pathname}?${paramKeys.join(',')}` : pathname;
    if (routeKey === lastRouteKeyRef.current) return;

    lastRouteKeyRef.current = routeKey;
    onRouteChanged(routeKey);
  }, [onRouteChanged, params, pathname, settings.enabled]);

  return null;
}

export function usePerformanceMonitorActions() {
  const context = useContext(PerformanceMonitorActionsContext);
  if (!context) {
    throw new Error('usePerformanceMonitorActions must be used within PerformanceMonitorProvider');
  }
  return context;
}

export function useOptionalPerformanceMonitorActions() {
  return useContext(PerformanceMonitorActionsContext);
}

export function usePerformanceMonitorSettings() {
  const context = useContext(PerformanceMonitorSettingsContext);
  if (!context) {
    throw new Error('usePerformanceMonitorSettings must be used within PerformanceMonitorProvider');
  }
  return context;
}

export function usePerformanceMonitorSnapshot() {
  const context = useContext(PerformanceMonitorSnapshotContext);
  if (!context) {
    throw new Error('usePerformanceMonitorSnapshot must be used within PerformanceMonitorProvider');
  }
  return context;
}

export function usePerformanceMonitor() {
  const actions = usePerformanceMonitorActions();
  const settings = usePerformanceMonitorSettings();
  const snapshot = usePerformanceMonitorSnapshot();

  return useMemo<PerformanceMonitorContextValue>(
    () => ({
      ...actions,
      settings,
      snapshot,
    }),
    [actions, settings, snapshot],
  );
}

type StackScreenListenerProps = {
  route: {
    name: string;
  };
};

type NativeStackTransitionEvent = {
  data: {
    closing: boolean;
  };
};

export function usePerformanceStackScreenListeners(scope: string) {
  const { traceNativeTransitionCancel, traceNativeTransitionEnd, traceNativeTransitionStart } =
    usePerformanceMonitorActions();

  return useCallback(
    ({ route }: StackScreenListenerProps) => {
      const target = `${scope}:${route.name}`;

      return {
        gestureCancel: () => traceNativeTransitionCancel(target),
        transitionEnd: (event: NativeStackTransitionEvent) =>
          traceNativeTransitionEnd(target, event.data.closing),
        transitionStart: (event: NativeStackTransitionEvent) =>
          traceNativeTransitionStart(target, event.data.closing),
      };
    },
    [scope, traceNativeTransitionCancel, traceNativeTransitionEnd, traceNativeTransitionStart],
  );
}
