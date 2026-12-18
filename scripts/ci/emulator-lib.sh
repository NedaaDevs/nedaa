# Helpers the emulator check scripts source; not a script on its own.
# shellcheck shell=bash

readonly APP_ID="dev.nedaa.android"
# Mecca, as longitude then latitude, the order `geo fix` takes.
readonly GEO_FIX=(39.8262 21.4225)

step() { echo "::group::$1"; }
fail() {
  echo "::error::$1"
  exit 1
}

logcat_pids=()
trap 'kill "${logcat_pids[@]}" 2>/dev/null || true' EXIT

# Writes the whole device log to <out>/logcat.txt.
start_device_log() {
  adb wait-for-device
  # The default ring buffer drops lines over a long run.
  adb logcat -G 16M
  adb logcat -c
  adb logcat -v threadtime >"$1/logcat.txt" 2>&1 &
  logcat_pids+=($!)
}

# Installs <apk> fresh, logging it to <out>/<log>; <grants> "none" grants none.
install_fresh() {
  local apk="$1" out="$2" grants="${3:-all}" log="${4:-logcat-app.txt}" app_uid
  # Location off makes Play services prompt over the app; on, the fix is used.
  adb shell cmd location set-location-enabled true
  adb emu geo fix "${GEO_FIX[@]}"
  adb uninstall "$APP_ID" >/dev/null 2>&1 || true
  if [ "$grants" = none ]; then
    adb install "$apk"
  else
    adb install -g "$apk"
  fi
  app_uid="$(adb shell cmd package list packages -U "$APP_ID" | sed -n 's/.*uid:\([0-9]*\).*/\1/p' | tr -d '\r')"
  [ -n "$app_uid" ] || fail "$APP_ID is not installed"
  # Every process the app starts shares its uid, so restarts stay in this log.
  adb logcat -v threadtime --uid="$app_uid" >"$out/$log" 2>&1 &
  logcat_pids+=($!)
}

# A loaded runner can drop the emulator off adb; reconnect before failing.
ensure_device() {
  adb reconnect offline >/dev/null 2>&1 || true
  timeout 90 adb wait-for-device || fail "The emulator went offline (runner fault, not the app)"
}

# Writes the running app's threads to <dir>: CPU per thread twice, 2 s apart, each
# thread's native stack, frame stats and the app's own log files. Never fails.
capture_app_state() {
  local dir="$1" pid
  mkdir -p "$dir"
  pid="$(adb shell pidof "$APP_ID" | tr -d '\r')" || true
  if [ -z "$pid" ]; then
    echo "$APP_ID is not running" >"$dir/threads.txt"
    return 0
  fi
  adb shell top -H -b -n 1 -p "$pid" >"$dir/top-1.txt" 2>&1 || true
  sleep 2
  adb shell top -H -b -n 1 -p "$pid" >"$dir/top-2.txt" 2>&1 || true
  # Another app's stacks and files need root; google_apis images ship su.
  adb shell su 0 debuggerd -b "$pid" >"$dir/backtrace.txt" 2>&1 || true
  adb shell su 0 sh -c "'cat /proc/$pid/task/*/stat'" >"$dir/task-stat.txt" 2>&1 || true
  adb shell dumpsys gfxinfo "$APP_ID" >"$dir/gfxinfo.txt" 2>&1 || true
  adb shell su 0 sh -c "'cd /data/data/$APP_ID/files/logs && tail -n 200 *'" >"$dir/app-logs.txt" 2>&1 || true
}
