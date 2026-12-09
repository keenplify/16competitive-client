/** Country/locale hints affect presentation only, never price or settlement. */
export function preferredPaymentProvider(
  country: string | null | undefined,
  timeZone: string,
  languages: readonly string[]
): 'paymongo' | 'paymento' | 'polar' {
  if (
    country?.toUpperCase() === 'PH' ||
    timeZone === 'Asia/Manila' ||
    languages.some(
      (language) => /(?:^|-)PH(?:-|$)/i.test(language) || /^(?:fil|tl)(?:-|$)/i.test(language)
    )
  )
    return 'paymongo'
  return 'polar'
}

/** Both initial selection and menu ordering use the available checkout methods. */
export function topUpMethods(
  preferred: 'paymongo' | 'paymento' | 'polar',
  priority: string | null | undefined,
  snapshot: import('./payments').PaymentSnapshot | null,
  communityOnly?: string,
  memberCommunityId = communityOnly
) {
  const providers = (
    preferred === 'paymongo'
      ? ['paymongo', 'polar', 'paymento']
      : preferred === 'polar'
        ? ['polar', 'paymento', 'paymongo']
        : ['paymento', 'paymongo', 'polar']
  ).map((id) => ({
    id,
    label:
      id === 'paymongo'
        ? 'PayMongo · PHP'
        : id === 'polar'
          ? 'Polar · Card'
          : 'Paymento · USDT',
    disabled:
      id === 'paymongo'
        ? !snapshot?.paymongo?.enabled
        : id === 'polar'
          ? !snapshot?.polar?.enabled
          : !snapshot?.enabled
  }))
  const manual = (snapshot?.manual?.methods ?? []).map((method) => ({
    id: method.id,
    label: method.name + ' · ' + method.currency,
    disabled: false,
    communityId: method.communityId
  }))
  const own = [
    ...providers.filter(
      (method) =>
        (method.id === 'paymongo' && snapshot?.paymongo?.communityId === communityOnly) ||
        (method.id === 'polar' && snapshot?.polar?.communityId === communityOnly)
    ),
    ...manual.filter((method) => method.communityId === communityOnly)
  ]
  // The API returns a community's own methods only to its members. A visitor
  // to a brand-only community page gets the platform's methods instead of an
  // empty list; a community's methods never show outside that community.
  const methods = (
    !communityOnly
      ? [...providers, ...manual]
      : own.length
        ? own
        : [...providers, ...manual.filter((method) => !method.communityId)]
  ).map(({ id, label, disabled }) => ({ id, label, disabled }))
  const preferredId = priority === 'community_gcash'
    ? snapshot?.manual?.methods.find(method => Boolean(memberCommunityId) && method.communityId === memberCommunityId && method.currency === 'PHP' && /gcash/i.test(method.name))?.id ?? 'paymongo'
    : priority
  const first = methods.find((method) => method.id === preferredId && !method.disabled)
  return first ? [first, ...methods.filter((method) => method !== first)] : methods
}
