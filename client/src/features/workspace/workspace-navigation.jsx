import { createContext } from 'react'

const LegacyShellContext = createContext(false)

export { LegacyShellContext }
export { Link, NavLink, useNavigate as useWorkspaceNavigate } from 'react-router-dom'
