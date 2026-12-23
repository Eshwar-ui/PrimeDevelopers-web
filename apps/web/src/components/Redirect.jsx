import { Navigate, useLocation } from 'react-router-dom'

/**
 * `<Navigate replace>` for a route inside the page transition.
 *
 * A redirect has nothing on screen to take away, and swapping it for its
 * destination could leave the transition waiting for an exit that never
 * finished: the address changed and the page stayed blank. The destination is
 * told which page it stands in for, and `transitionKey` keeps the two as one
 * page, so there is no swap to get stuck in.
 */
export default function Redirect({ to }) {
  const { pathname } = useLocation()
  return <Navigate to={to} replace state={{ redirectedFrom: pathname }} />
}

/** What the page transition calls this page. */
export const transitionKey = (location) => location.state?.redirectedFrom ?? location.pathname
