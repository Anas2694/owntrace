import { createContext, useContext } from 'react'

const TraceContext = createContext(null)
const useTrace = () => useContext(TraceContext)

export { TraceContext, useTrace }
