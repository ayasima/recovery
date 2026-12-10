#!/system/bin/sh
# Philips S6205 (UMS9230): Early-boot Vol+ -> Recovery trigger
# Runs in background during early boot (0s delay on normal boot).
# If Vol+ is pressed or released within the first 10s of boot, reboots into Recovery.

(
  # Wait briefly for input device nodes
  i=0
  while [ "$i" -lt 20 ]; do
    ls /dev/input/event* >/dev/null 2>&1 && break
    sleep 0.2
    i=$((i + 1))
  done

  FIFO="/dev/.s6205_volup_fifo.$$"
  rm -f "$FIFO"
  if ! mkfifo "$FIFO" 2>/dev/null; then
    FIFO="/data/adb/.s6205_volup_fifo.$$"
    rm -f "$FIFO"
    mkfifo "$FIFO" 2>/dev/null || exit 0
  fi

  getevent -l > "$FIFO" 2>/dev/null &
  GPID=$!

  (
    sleep 10
    kill "$GPID" 2>/dev/null
  ) &
  TPID=$!

  while IFS= read -r line; do
    case "$line" in
      *KEY_VOLUMEUP*)
        kill "$GPID" "$TPID" 2>/dev/null
        rm -f "$FIFO"
        /system/bin/setprop sys.powerctl reboot,recovery 2>/dev/null
        /system/bin/reboot recovery 2>/dev/null
        exit 0
        ;;
    esac
  done < "$FIFO"

  kill "$GPID" "$TPID" 2>/dev/null
  rm -f "$FIFO"
) &
