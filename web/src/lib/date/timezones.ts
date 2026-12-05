export interface TimezoneOption {
  value: string
  label: string
  searchKey: string
}

const FALLBACK_TIMEZONES = [
  'UTC',
  'Asia/Bangkok',
  'Asia/Ho_Chi_Minh',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Asia/Seoul',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
  'Australia/Sydney',
]

let cachedTimezones: TimezoneOption[] | null = null

export function getAllTimezones(): TimezoneOption[] {
  if (cachedTimezones) {
    return cachedTimezones
  }

  const now = new Date()
  let rawList: string[] = []

  try {
    if (typeof Intl !== 'undefined' && typeof Intl.supportedValuesOf === 'function') {
      rawList = Intl.supportedValuesOf('timeZone')
    }
  } catch {
    rawList = []
  }

  if (rawList.length === 0) {
    rawList = FALLBACK_TIMEZONES
  }

  cachedTimezones = rawList.map((tz) => {
    let offset = ''
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        timeZoneName: 'longOffset',
      }).formatToParts(now)
      offset = parts.find((p) => p.type === 'timeZoneName')?.value || ''
    } catch {
      offset = ''
    }

    const label = offset ? `(${offset}) ${tz}` : tz
    const searchKey = `${tz} ${offset} ${tz.replace(/_/g, ' ')}`

    return {
      value: tz,
      label,
      searchKey,
    }
  })

  return cachedTimezones
}
