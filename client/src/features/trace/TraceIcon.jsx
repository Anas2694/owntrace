import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowUp02Icon, Cancel01Icon, Copy01Icon, Mic01Icon, StopIcon, Tick02Icon } from '@hugeicons/core-free-icons'

const icons = { close: Cancel01Icon, send: ArrowUp02Icon, stop: StopIcon, mic: Mic01Icon, copy: Copy01Icon, check: Tick02Icon }

function TraceIcon({ name }) {
  return <HugeiconsIcon icon={icons[name]} size={24} strokeWidth={1.7} aria-hidden="true" />
}

export default TraceIcon
