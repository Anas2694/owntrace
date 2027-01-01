const isGuestPath = (pathname) => ['/', '/login', '/register', '/onboarding', '/privacy-policy', '/terms'].includes(pathname) || /^\/demo(?:\/|$)/.test(pathname)

export { isGuestPath }
