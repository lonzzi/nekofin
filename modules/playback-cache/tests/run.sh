#!/bin/bash
set -euo pipefail

# Compile the production cores on the host. Kotlin reuses the JDK and cached
# dependencies from a debug Android build. Neither test needs a running device.
cd "$(dirname "$0")"
build="$(mktemp -d "${TMPDIR:-/tmp}/nekofin-cache.XXXXXX")"
trap 'rm -rf "$build"' EXIT
target="${1:-both}"
if [[ "$target" != swift && "$target" != kotlin && "$target" != both ]]; then
  echo "Usage: $0 [swift|kotlin|both]" >&2
  exit 1
fi

if [[ "$target" != kotlin ]]; then
  swiftc ../ios/RangeCache.swift main.swift -o "$build/swift"
  CACHE_DRIVER="$build/swift" node --test ranges.test.mjs
fi

if [[ "$target" != swift ]]; then
  gradle="${GRADLE_USER_HOME:-$HOME/.gradle}"
  deps="$gradle/caches/modules-2/files-2.1"
  shopt -s nullglob
  compiler=("$gradle"/wrapper/dists/gradle-*/*/gradle-*/lib/kotlin-compiler-embeddable-2.*.jar)
  okhttp=("$deps"/com.squareup.okhttp3/okhttp/4.12.0/*/okhttp-4.12.0.jar)
  okio=("$deps"/com.squareup.okio/okio-jvm/3.*/*/okio-jvm-3.*.jar)
  if (( !${#compiler[@]} || !${#okhttp[@]} || !${#okio[@]} )); then
    echo "Build Android first to populate the Gradle cache." >&2
    exit 1
  fi
  lib="$(dirname "${compiler[0]}")"
  stdlib=("$lib"/kotlin-stdlib-2.*.jar)
  export TEST_CP="$build/test.jar:${stdlib[0]}:${okhttp[0]}:${okio[0]}"
  java -cp "$lib/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect \
    -classpath "${TEST_CP#*:}" -d "$build/test.jar" \
    ../android/src/main/java/expo/modules/playbackcache/RangeCache.kt Test.kt
  cat > "$build/kotlin" <<'EOF'
#!/bin/sh
exec java -cp "$TEST_CP" expo.modules.playbackcache.TestKt "$@"
EOF
  chmod +x "$build/kotlin"
  CACHE_DRIVER="$build/kotlin" node --test ranges.test.mjs
fi
