import { SettingsActionTitle } from '@/components/ui/SettingsVisual';
import { useAppTheme } from '@/lib/theme';
import React, {
  Children,
  createContext,
  Fragment,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  DeviceEventEmitter,
  Text,
  TurboModuleRegistry,
  useWindowDimensions,
  View,
} from 'react-native';

import { useDesktop } from './runtime';

const native = TurboModuleRegistry.getEnforcing('NekofinSettingsForm');
export const FormVisibility = createContext(true);
let serial = 0;

// These elements are the public NativeSettings interface used by the iPad
// screens. The form consumes their props as one WinUI tree per viewport.
export function NativeSettingsSection() {
  return null;
}
export function NativeSettingsItem() {
  return null;
}
export function NativeSettingsSwitch() {
  return null;
}
export function NativeSettingsPicker() {
  return null;
}
export function NativeSettingsSlider() {
  return null;
}
export function NativeSettingsTextField() {
  return null;
}
export function NativeSettingsChoiceList() {
  return null;
}

function flatten(children) {
  return Children.toArray(children).flatMap((child) =>
    child.type === Fragment ? flatten(child.props.children) : [child],
  );
}

function text(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'number' || typeof node === 'string') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  if (node.props?.primary != null)
    return [node.props.primary, node.props.secondary].filter(Boolean).join(' · ');
  return text(node.props?.children);
}

function buildForm(children, dark) {
  const rows = [];
  const callbacks = new Map();
  function add(type, props) {
    const id = String(rows.length);
    const { title, subtitle, disabled, value, options, onValueChange, onPress } = props;
    const row = {
      id,
      title: text(title ?? props.label),
      subtitle: text(subtitle),
      disabled: !!disabled || !!props.busy,
      tone: title?.type === SettingsActionTitle ? (title.props.tone ?? 'danger') : '',
      disclosure: !!props.disclosure,
      logo: props.leading?.props?.type || '',
    };
    if (type === NativeSettingsChoiceList) {
      options.forEach((option, i) => {
        const item = {
          ...row,
          kind: 'choice',
          title: option.title,
          group: id,
          checked: value === option.value,
          id: id + '-' + i,
        };
        rows.push(item);
        callbacks.set(item.id, () => onValueChange(option.value));
      });
      return;
    }
    if (type === NativeSettingsSwitch) {
      Object.assign(row, { kind: 'toggle', checked: !!value });
      callbacks.set(id, (v) => onValueChange(v === '1'));
    } else if (type === NativeSettingsPicker) {
      Object.assign(row, {
        kind: 'picker',
        options: options.map((item) => item.title),
        index: options.findIndex((item) => item.value === value),
      });
      callbacks.set(id, (v) => {
        if (options[Number(v)]) onValueChange(options[Number(v)].value);
      });
    } else if (type === NativeSettingsSlider) {
      const { min, max, step, formatValue } = props;
      Object.assign(row, {
        kind: 'slider',
        number: value,
        min,
        max,
        step,
        formatted: formatValue?.(value) ?? String(value),
      });
      callbacks.set(id, (v) =>
        onValueChange(
          Math.max(
            min,
            Math.min(max, Number((min + Math.round((Number(v) - min) / step) * step).toFixed(8))),
          ),
        ),
      );
    } else if (type === NativeSettingsTextField) {
      Object.assign(row, { kind: 'field', value, placeholder: props.placeholder || '' });
      callbacks.set(id, props.onChangeText);
      callbacks.set(id + ':submit', props.onSubmitEditing);
    } else {
      row.kind = onPress ? 'action' : 'info';
      callbacks.set(id, onPress);
    }
    rows.push(row);
  }
  for (const section of flatten(children)) {
    const items = flatten(section.props.children);
    // The shared server type picker wraps the title in FieldGroup.SectionHeader.
    const header = section.type === NativeSettingsSection ? section.props.title : items.shift();
    rows.push({ kind: 'section', title: text(header) });
    for (const item of items) add(item.type, item.props);
    rows.push({ kind: 'footer', title: text(section.props.footer) });
  }
  const shape = JSON.stringify([
    dark,
    rows.map(({ kind, title, options, tone, disclosure, logo, min, max, step }) => [
      kind,
      kind === 'footer' ? '' : title,
      options,
      tone,
      disclosure,
      logo,
      min,
      max,
      step,
    ]),
  ]);
  return { rows, callbacks, shape };
}

export function NativeSettingsForm({ children, testID }) {
  const anchor = useRef(null);
  const [page] = useState(() => String(++serial));
  const { playing } = useDesktop();
  const visible = useContext(FormVisibility) && !playing;
  const theme = useAppTheme();
  const [failed, setFailed] = useState(false);
  const [rect, setRect] = useState(null);
  const { width, height } = useWindowDimensions();
  const { rows, shape, callbacks } = buildForm(children, theme.isDark);
  const current = useRef(callbacks);
  current.current = callbacks;
  const layout = React.useCallback(() => {
    anchor.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        const next = [x, y, w, h];
        setRect((prev) => (prev?.every((v, i) => v === next[i]) ? prev : next));
      }
    });
  }, []);
  useLayoutEffect(() => {
    if (!visible) return;
    const listener = DeviceEventEmitter.addListener('nekofinSettingsChange', (event) => {
      if (event.page === page) current.current.get(event.id)?.(event.value);
    });
    const frame = requestAnimationFrame(layout);
    return () => {
      cancelAnimationFrame(frame);
      listener.remove();
      native.hide(page);
    };
  }, [page, visible, layout]);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(layout);
    return () => cancelAnimationFrame(frame);
  }, [width, height, layout]);
  useLayoutEffect(() => {
    if (!visible || !rect) return;
    let alive = true;
    native.update(page, shape, theme.isDark, ...rect, rows).then((ok) => {
      if (alive) setFailed(!ok);
    });
    return () => {
      alive = false;
    };
  }, [visible, rect, page, shape, theme.isDark, rows]);

  return (
    <View ref={anchor} testID={testID} collapsable={false} onLayout={layout} style={{ flex: 1 }}>
      {failed && <Text style={{ color: theme.colors.text }}>无法加载 Windows 设置控件</Text>}
    </View>
  );
}
