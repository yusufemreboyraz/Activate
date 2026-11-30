// Interface language: Turkish (default) or English, chosen with the TR/EN switch
// and kept in a cookie so the server renders the right language first.
// Pure and client-safe: server code reads the cookie through lib/locale.ts.
import {
  clockTr,
  dayMonthTr,
  dayMonthYearTr,
  durationSinceTr,
  durationTr,
  monthShortTr,
  weekdayShortTr,
  weekdayTr,
} from '@/lib/format';
import type { BlockStatus } from '@/lib/officeHours';
import { appTimeZone } from '@/lib/time';

export const LOCALES = ['tr', 'en'] as Pair;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = 'activate-lang';
export const DEFAULT_LOCALE: Locale = 'tr';
export const LOCALE_LABEL: Record<Locale, string> = { tr: 'TR', en: 'EN' };

export function parseLocale(value: string | undefined | null): Locale {
  return (LOCALES as readonly string[]).includes(value ?? '') ? (value as Locale) : DEFAULT_LOCALE;
}

// ───────────── English formatting (Turkish lives in lib/format.ts) ─────────────

const MIN = 60_000;

// 4h 12m · 45m · 2h · <1m · 0m
export function durationEn(ms: number): string {
  if (ms <= 0) return '0m';
  if (ms < MIN / 2) return '<1m';
  const totalMin = Math.round(ms / MIN);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

const utcDate = (d: string) => new Date(`${d}T12:00:00Z`);
const en = (opts: Intl.DateTimeFormatOptions) => (d: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(utcDate(d));

export type Formatter = {
  duration: (ms: number) => string;
  durationShown: (ms: number) => string;
  clock: (date: Date) => string;
  weekday: (date: string) => string;
  weekdayShort: (date: string) => string;
  dayMonth: (date: string) => string;
  dayMonthYear: (date: string) => string;
  monthShort: (monthIndex: number) => string;
};

const FORMAT: Record<Locale, Formatter> = {
  tr: {
    duration: durationTr,
    durationShown: (ms) => (ms <= 0 ? '—' : durationTr(ms)),
    clock: (d) => clockTr(d),
    weekday: weekdayTr,
    weekdayShort: weekdayShortTr,
    dayMonth: dayMonthTr,
    dayMonthYear: dayMonthYearTr,
    monthShort: monthShortTr,
  },
  en: {
    duration: durationEn,
    durationShown: (ms) => (ms <= 0 ? '—' : durationEn(ms)),
    clock: (d) => new Intl.DateTimeFormat('en-GB', { timeZone: appTimeZone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d),
    weekday: en({ weekday: 'long' }),
    weekdayShort: en({ weekday: 'short' }),
    dayMonth: en({ day: 'numeric', month: 'long' }),
    dayMonthYear: en({ day: 'numeric', month: 'long', year: 'numeric' }),
    // Fixed list: ICU builds disagree on September ("Sep" vs "Sept").
    monthShort: (i) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i] ?? '',
  },
};

export function formatter(locale: Locale): Formatter {
  return FORMAT[locale];
}

// ───────────── Messages ─────────────

type Pair = readonly [string, string];
type Triple = readonly [string, string, string];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const tr = {
  meta: {
    description: 'Ekibin Slack’te ne zaman aktif olduğunu canlı gösterir.',
    team: 'Ekip',
    signIn: 'Giriş',
    linkSignIn: 'Slack bağlantısıyla giriş',
    notFound: 'Bulunamadı',
    installError: 'Bağlanamadı',
    installSuccess: 'Workspace bağlandı',
  },
  skip: 'İçeriğe geç',
  logoLabel: 'Activate, bugüne git',
  language: 'Dil',
  menu: { connect: 'Slack workspace bağla', signOut: 'Çıkış yap' },
  people: (n: number) => `${n} kişi`,
  footer: { poll: 'Slack durumları 2 dakikada bir okunur.', honest: 'Slack’te aktif görünmek, çalışmak demek değildir.' },
  presence: { active: 'aktif', away: 'uzakta', unknown: 'bilinmiyor' },
  live: {
    title: 'Veri Slack’ten 2 dakikada bir okunur; sayfa 30 saniyede bir yenilenir.',
    waiting: 'İlk veri bekleniyor',
    live: 'Canlı',
    stale: (ago: string) => `Son veri ${ago}`,
    fresh: (ago: string) => `Canlı · ${ago} güncellendi`,
    ago: (s: number) => (s < 60 ? `${s} sn önce` : s < 3600 ? `${Math.round(s / 60)} dk önce` : `${Math.round(s / 3600)} saat önce`),
  },
  day: {
    pick: 'Gün seç',
    pickDate: 'Tarih seç',
    prev: (d: string) => `Önceki gün, ${d}`,
    next: (d: string) => `Sonraki gün, ${d}`,
    today: 'Bugün',
    yesterday: 'Dün',
    goToday: 'Bugüne git',
    backToday: 'Bugüne dön',
  },
  now: 'şu an',
  state: {
    activeFor: (ms: number) => `${durationSinceTr(ms)} aktif`,
    activeNow: 'şu an aktif',
    lastActive: (when: string) => `son aktif ${when}`,
    notSeen: 'henüz görülmedi',
    sessions: (n: number) => `${n} aktif aralık`,
    notActiveThatDay: 'bu gün aktif değildi',
  },
  team: {
    dayNav: 'Ekibin günü',
    summary: 'Günün özeti',
    word: 'aktif',
    srNow: ' kişi şu an Slack’te',
    liveCap: (people: number, active: number) => [`${people} kişiden ${active} kişi şu an Slack’te aktif. Ekip bugün toplam `, ' aktifti.'] as Pair,
    pastSr: (d: string) => `${d} günü ekip toplamı `,
    pastCap: (d: string, people: number, withTime: number) => [`${d} günü ${people} kişiden ${withTime} kişi Slack’te aktifti; ekip toplam `, '.'] as Pair,
    title: 'Ekip',
    order: (live: boolean): string => (live ? 'Önce şu an aktif olanlar, sonra alfabetik' : 'Alfabetik'),
    strip: (live: boolean) => `şerit: günün 24 saati, siyah = aktif${live ? ', pembe çizgi = şimdi' : ''}`,
    firstDataTitle: 'İlk veri yolda.',
    firstDataBody: 'Workspace bağlandı ama Slack’ten henüz okuma gelmedi. İlk okuma 2 dakika içinde gelir; sayfa kendini yeniler.',
    you: 'sen',
    guest: 'Slack misafiri',
    guestTitle: 'Bu kişi Slack’te misafir hesapla bulunuyor',
    srToday: 'bugün ',
    srOn: (d: string) => `${d} günü `,
    note: 'Süreler, Slack’te yeşil “aktif” noktasıyla göründüğün zamandır: Slack açık ve kullanılıyorken aktif sayılırsın. Toplantıda, telefonda ya da odaklanmış çalışırken burada görünmeyebilirsin. Bu bir çalışma süresi ölçümü değildir; liste kimseyi sıralamaz.',
    noTeamTitle: 'Henüz bir ekibin yok.',
    noTeamBody: (email: string) => `${email} adresi, Activate’e bağlı hiçbir Slack ekibinde üye olarak görünmüyor.`,
    noTeamAdmin: ' Bir Slack workspace’i bağlayarak başla.',
    noTeamMember: ' Ekibinin Slack’te kullandığın hesabıyla girdiğinden emin ol; olmadıysa Activate linkini paylaşan kişiye sor.',
    otherAccount: 'Başka hesapla giriş yap',
  },
  log: {
    today: 'Bugünün hareketleri',
    thatDay: 'Günün hareketleri',
    emptyLive: 'bugün henüz hareket yok',
    emptyPast: 'bu gün hareket yok',
    active: 'aktif oldu',
    away: 'uzaklaştı',
  },
  person: {
    back: 'Tüm ekip',
    total: 'Toplam',
    sessions: 'Aktif aralık',
    longest: 'En uzun',
    first: 'İlk',
    last: 'Son',
    dayTitle: 'Gün',
    dayDesc: '00:00’dan 24:00’a, Slack’te aktif olduğu aralıklar',
    sessionsTitle: 'Aralıklar',
    noSessions: 'Aktif aralık yok',
    noneToday: 'Bugün henüz Slack’te aktif olmadı.',
    noneThatDay: 'Bu gün Slack’te aktif değildi.',
    to: ' ile ',
    weekTitle: 'Hafta',
    weekTotal: (d: string) => `Toplam ${d}`,
    yearDesc: 'Her kare bir gün; bir kareye tıkla, o güne git',
  },
  strip: {
    none: 'Bu gün Slack’te aktif değildi.',
    list: (n: number, parts: string) => `${n} aktif aralık: ${parts}`,
  },
  week: { notYet: 'henüz gelmedi' },
  heat: {
    summary: (year: string, days: number, total: string) => `${year} yılında ${days} gün aktif, toplam ${total}.`,
    weekdays: ['pzt', 'çar', 'cum'],
    less: 'az',
    more: 'çok · 1 kare = 1 gün',
  },
  loading: 'Yükleniyor',
  signin: {
    errors: {
      AccessDenied: {
        title: 'Bu Slack hesabı bağlı bir ekipte bulunamadı.',
        body: 'Activate’e bağlı bir Slack workspace’inde kullandığın hesapla giriş yap. Emin değilsen, Activate linkini paylaşan kişiye sor.',
      },
      LinkExpired: {
        title: 'Bu giriş bağlantısı artık geçerli değil.',
        body: 'Bağlantılar 10 dakika geçerli ve tek kullanımlık. Slack’te /activate yazıp yenisini al.',
      },
      OAuthCallbackError: { title: 'Slack girişi yarıda kaldı.', body: 'Slack onay ekranında iptal edilmiş olabilir. Tekrar dene.' },
      Configuration: { title: 'Giriş şu an çalışmıyor.', body: 'Sunucu tarafında bir ayar eksik. Yöneticine haber ver.' },
    } as Record<string, { title: string; body: string }>,
    fallback: { title: 'Giriş tamamlanamadı.', body: 'Bir şey ters gitti. Tekrar dene; sürerse yöneticine yaz.' },
    title: ['Kim', 'burada?'] as Pair,
    leadBefore: 'Activate, ekibinden kimin Slack’te ',
    leadEm: 'şu an aktif',
    leadAfter: ' olduğunu ve bugün ne kadar aktif kaldığını gösterir.',
    privacy: 'Herkes yalnızca üyesi olduğu Slack ekiplerini görür. Şifre yok: Slack hesabınla girersin.',
    button: 'Slack ile giriş yap',
    fineBefore: 'Telefondan mı giriyorsun? Slack uygulamasında herhangi bir sohbete ',
    fineAfter: ' yaz; gelen “Activate’e gir” bağlantısına dokun. Şifre ya da workspace adresi sorulmaz.',
    foot: 'Slack durumları 2 dakikada bir okunur · Slack’te aktif görünmek çalışmak demek değildir',
    badge: ['2 dk’da', 'bir', 'yenilenir'] as Triple,
  },
  link: {
    title: ['Slack’ten', 'geldin.'] as Pair,
    lead: 'Bağlantın hazır. Tek dokunuşla Activate’e gir; bağlantı bir kez kullanılabilir ve 10 dakika geçerlidir.',
    button: 'Activate’e gir',
    missingTitle: 'Bağlantı eksik.',
    missingBody: 'Slack’te /activate yazıp gelen bağlantıyı aç.',
  },
  install: {
    errors: {
      access_denied: 'Slack onay ekranında “İptal” seçildi. Hazır olduğunda tekrar başlat.',
      invalid_state: 'Bağlantı isteğinin süresi doldu. “Tekrar dene” ile yeniden başlat.',
      not_signed_in: 'Kurulumu tamamlamak için önce Activate’e Slack ile giriş yap.',
      team_not_allowed: 'Bu Slack workspace’i Activate’e bağlamaya izin verilmiyor.',
      token_exchange_failed: 'Slack yetkilendirmeyi tamamlamadı. Tekrar dene.',
      no_code: 'Slack’ten yetkilendirme kodu gelmedi. Tekrar dene.',
      config_error: 'Sunucu tarafında bir ayar eksik. Yöneticine haber ver.',
    } as Record<string, string>,
    unexpected: 'Beklenmedik bir hata oluştu. Tekrar dene; sürerse yöneticine yaz.',
    failTitle: 'Bağlanamadı.',
    failLead: 'Slack workspace’i Activate’e bağlanmadı.',
    retry: 'Tekrar dene',
    successTitle: 'Bağlandı!',
    successLead: 'İlk veriler 2 dakika içinde gelir. Ekibindekiler Slack hesaplarıyla girip yalnızca kendi ekiplerini görür.',
  },
  notFound: {
    appTitle: 'Sayfa bulunamadı.',
    appBody: 'Bu bağlantıdaki kişi ya da sayfa yok. Bağlantı eski olabilir ya da bu kişi senin ekiplerinden birinde değil.',
    title: ['Sayfa', 'yok.'] as Pair,
    body: 'Bu bağlantıda bir sayfa bulunamadı. Bağlantı eski ya da eksik olabilir.',
  },
  office: {
    nav: { label: 'Sayfa', today: 'Bugün', office: 'Ofis saatleri' },
    status: { upcoming: 'bekliyor', live: 'sürüyor', done: 'yapıldı', partial: 'kısmen', missed: 'yapılmadı', excused: 'mazeretli' } as Record<BlockStatus, string>,
    pct: (n: number) => `%${n}`,
    offPlan: (d: string) => `+${d} plan dışı`,
    // "Bugün 6 ofis saati: 3 yapıldı · 1 sürüyor"
    teamLine: (planned: number, parts: string[]) => `Bugün ${planned} ofis saati${parts.length ? `: ${parts.join(' · ')}` : ''}`,
    teamLinePast: (d: string, planned: number, parts: string[]) => `${d} günü ${planned} ofis saati${parts.length ? `: ${parts.join(' · ')}` : ''}`,
    count: (n: number, status: BlockStatus) => `${n} ${({ upcoming: 'bekliyor', live: 'sürüyor', done: 'yapıldı', partial: 'kısmen', missed: 'yapılmadı', excused: 'mazeretli' } as Record<BlockStatus, string>)[status]}`,
    // Over the blocks that have ended; the rest are counted as still to come.
    summary: (done: number, over: number, excused: number, fill: number | null, left: number) =>
      [over ? `${done}/${over} yapıldı` : '', excused ? `${excused} mazeretli` : '', fill == null ? '' : `%${fill} doluluk`, left ? `${left} ofis saati kaldı` : '']
        .filter(Boolean)
        .join(' · '),
    weekLegend: 'pembe kesik çizgi = planlanan ofis saati',
    title: 'Ofis saatleri',
    weekNav: 'Hafta',
    prevWeek: 'Önceki hafta',
    nextWeek: 'Sonraki hafta',
    thisWeek: 'Bu hafta',
    goThisWeek: 'Bu haftaya git',
    weekRange: (a: string, b: string) => `${a} – ${b}`,
    mine: 'Senin haftan',
    theirs: (name: string) => `${name} · hafta`,
    noPlanMine: 'Henüz ofis saati girmedin. Haftalık saatlerini bir kez gir; yapılıp yapılmadığını Activate Slack’ten kendisi işaretler.',
    noPlanOther: 'Bu kişi henüz ofis saati girmedi.',
    edit: 'Saatlerimi düzenle',
    editOther: 'Saatleri düzenle',
    excuse: 'Mazeret yaz',
    team: 'Ekip',
    teamDesc: 'Alfabetik · bir güne tıkla, o günü aç',
    noPlanRow: 'plan yok',
    emptyDay: '—',
    howTitle: 'Nasıl işaretleniyor?',
    how: 'Ofis saatinin en az %90’ında Slack’te aktifsen yapıldı, 5 dakikadan azsa yapılmadı, arasıysa kısmen sayılır. Kısa “uzakta” anları (5 dakikaya kadar) aktif sayılır. Mazeret yazdığın saat yapılmadıysa mazeretli görünür.',
    youDot: 'sen',
    dayName: (date: string, today: string, tomorrow: string, yesterday: string, weekday: string, dayMonth: string) =>
      date === today ? `Bugün · ${dayMonth}` : date === tomorrow ? `Yarın · ${dayMonth}` : date === yesterday ? `Dün · ${dayMonth}` : `${weekday} · ${dayMonth}`,
    editor: {
      title: 'Ofis saatlerim',
      titleOther: (name: string) => `${name} · ofis saatleri`,
      desc: 'Her güne istediğin kadar saat ekle. Kaydettiğinde bugünden itibaren geçerli olur; geçmiş günler eski plana göre kalır.',
      add: '+ saat ekle',
      remove: 'Kaldır',
      from: 'Başlangıç',
      to: 'Bitiş',
      off: 'ofis saati yok',
      copyWeekdays: 'Pazartesi’yi hafta içine kopyala',
      clearWeekend: 'Hafta sonunu boşalt',
      total: (d: string) => `Haftada ${d}`,
      save: 'Kaydet',
      saving: 'Kaydediliyor…',
      cancel: 'Vazgeç',
      saved: 'Kaydedildi. Yeni saatler bugünden itibaren geçerli.',
      remind: 'Her ofis saatimden 10 dakika önce Slack’ten hatırlat (zaten aktifsem ya da mazeret yazdıysam gelmez)',
      errors: {
        step: 'Saatler 15 dakikalık adımlarla girilmeli.',
        range: 'Bitiş saati başlangıçtan sonra olmalı.',
        overlap: 'Aynı gündeki iki saat çakışıyor.',
        weekday: 'Geçersiz gün.',
        forbidden: 'Bu kişinin saatlerini değiştiremezsin.',
      },
    },
    excuseForm: {
      title: 'Mazeret yaz',
      desc: 'Yapamayacağın (ya da yapamadığın) ofis saatlerini seç. Ekipteki herkes görür.',
      pick: 'Ofis saatleri',
      none: 'Dünden önümüzdeki haftaya kadar mazeret yazılacak bir ofis saati yok.',
      reason: 'Mazeret',
      placeholder: 'ör. Sınavım var',
      send: 'Mazereti ekle',
      sending: 'Ekleniyor…',
      sent: 'Mazeret eklendi.',
      notify: 'Ekibin Slack kanalına da yaz',
      had: (r: string) => `şu anki mazeret: “${r}”`,
      delete: 'Mazereti sil',
      errors: {
        reason: 'Mazeret boş olamaz ve en fazla 280 karakter olabilir.',
        empty: 'En az bir ofis saati seç.',
        block: 'Seçtiğin saat artık planda yok; sayfayı yenile.',
        forbidden: 'Bu kişi adına mazeret yazamazsın.',
      },
    },
    personTitle: 'Ofis saatleri',
    planTitle: 'Haftalık plan',
    recentTitle: 'Son 14 gün',
    recentNone: 'Son 14 günde ofis saati yok.',
    weekTitle: 'Bu haftanın ofis saatleri',
  },
  reconnect: {
    title: 'Activate güncellendi',
    admin: 'Ofis saatleri artık Slack’te de çalışıyor: /activate mazeret, mazeret kanalı ve ofis saatinden önce hatırlatma. Bunlar için bu workspace’in bir kez yeniden bağlanması gerekiyor. Slack yalnızca yeni “mesaj gönderme” iznini onaylatır; veriler ve ayarlar aynen kalır.',
    adminButton: 'Workspace’i yeniden bağla',
    member: (admins: string) => `Slack’ten mazeret yazma ve hatırlatmalar, bu workspace bir kez yeniden bağlanınca açılacak. Bunu bir Slack admini yapabilir${admins ? `: ${admins}` : ''}.`,
    copy: 'Admine gönderilecek mesajı kopyala',
    copied: 'Kopyalandı. Slack’te admine yapıştırıp gönder.',
    message: (link: string) => `Merhaba! Activate güncellendi: ofis saatleri artık Slack’te de var (/activate mazeret, mazeret kanalı, ofis saatinden önce hatırlatma). Bunların çalışması için workspace’in bir kez yeniden bağlanması gerekiyor. Şu sayfayı açıp “Workspace’i yeniden bağla”ya basman yeterli; Slack sadece mesaj gönderme iznini soracak: ${link}`,
  },
  tour: {
    label: 'Yenilikler turu',
    introKicker: 'Yeni',
    introTitle: 'Ofis saatleri',
    introBody: 'Ofis saatlerin artık Activate’te ve kendiliğinden işaretleniyor. Neyin nerede olduğunu 6 adımda göstereyim mi?',
    start: 'Turu başlat',
    later: 'Şimdi değil',
    back: 'Geri',
    next: 'İleri',
    done: 'Bitir',
    skip: 'Turu kapat',
    step: (i: number, n: number) => `${i}/${n}`,
    replay: 'Yenilikleri göster',
    steps: {
      tab: ['Ofis saatleri burada', 'Haftalık ofis saatlerini bir kez gir. Activate Slack’teki aktifliğine bakar ve her birini yapıldı, kısmen ya da yapılmadı diye kendisi işaretler.'],
      week: ['Senin haftan', 'Her ofis saatinin durumu burada. Bloğun %90’ında aktifsen yapıldı sayılır; plan dışında çalıştığın süre de ayrıca yazar.'],
      edit: ['Saatlerini buradan gir', 'Her güne istediğin kadar saat ekleyebilirsin; hafta içi ve hafta sonu farklı olabilir. Ofis saatinden 10 dakika önce gelen Slack hatırlatmasını da bu sayfadan kapatırsın.'],
      excuse: ['Yapamayacaksan mazeret yaz', 'Birden fazla saati seçip tek mazeret yazabilirsin; önceden de olur, sonradan da. Ekip görür, istersen Slack kanalına da düşer.'],
      team: ['Ekibin haftası', 'Kim hangi ofis saatini yaptı, bir bakışta. Bir güne tıklayınca o günün ayrıntısı açılır.'],
      slack: ['Slack’ten de olur', 'Slack’te /activate mazeret yaz: aynı pencere açılır, saatlerini seçip mazeretini yazarsın. /activate yardım tüm komutları gösterir.'],
    } as Record<string, Pair>,
  },
  error: {
    title: 'Bir şey koptu.',
    body: 'Sayfa yüklenirken bir hata oluştu. Veriler güvende; tekrar denemek genelde yeter.',
    code: (c: string) => ` (kod: ${c})`,
  },
};

export type Messages = typeof tr;

const enMessages: Messages = {
  meta: {
    description: 'Shows live when your team is active on Slack.',
    team: 'Team',
    signIn: 'Sign in',
    linkSignIn: 'Sign in with a Slack link',
    notFound: 'Not found',
    installError: 'Not connected',
    installSuccess: 'Workspace connected',
  },
  skip: 'Skip to content',
  logoLabel: 'Activate, go to today',
  language: 'Language',
  menu: { connect: 'Connect a Slack workspace', signOut: 'Sign out' },
  people: (n) => plural(n, 'person', 'people'),
  footer: { poll: 'Slack presence is read every 2 minutes.', honest: 'Showing as active on Slack is not the same as working.' },
  presence: { active: 'active', away: 'away', unknown: 'unknown' },
  live: {
    title: 'Data is read from Slack every 2 minutes; the page refreshes every 30 seconds.',
    waiting: 'Waiting for first data',
    live: 'Live',
    stale: (ago) => `Last data ${ago}`,
    fresh: (ago) => `Live · updated ${ago}`,
    ago: (s) => (s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)}h ago`),
  },
  day: {
    pick: 'Pick a day',
    pickDate: 'Pick a date',
    prev: (d) => `Previous day, ${d}`,
    next: (d) => `Next day, ${d}`,
    today: 'Today',
    yesterday: 'Yesterday',
    goToday: 'Go to today',
    backToday: 'Back to today',
  },
  now: 'now',
  state: {
    activeFor: (ms) => {
      const d = durationEn(ms);
      return d === '<1m' || d === '0m' ? 'active just now' : `active for ${d}`;
    },
    activeNow: 'active now',
    lastActive: (when) => `last active ${when}`,
    notSeen: 'not seen yet',
    sessions: (n) => plural(n, 'session', 'sessions'),
    notActiveThatDay: 'not active this day',
  },
  team: {
    dayNav: 'The team’s day',
    summary: 'Day summary',
    word: 'active',
    srNow: ' people on Slack right now',
    liveCap: (people, active) => [`${active} of ${people} people are active on Slack right now. The team has been active for `, ' today.'] as Pair,
    pastSr: (d) => `Team total on ${d} `,
    pastCap: (d, people, withTime) => [`On ${d}, ${withTime} of ${people} people were active on Slack; team total `, '.'] as Pair,
    title: 'Team',
    order: (live) => (live ? 'Active now first, then A–Z' : 'A–Z'),
    strip: (live) => `strip: the day’s 24 hours, black = active${live ? ', pink line = now' : ''}`,
    firstDataTitle: 'First data on its way.',
    firstDataBody: 'The workspace is connected but no reading has come from Slack yet. The first one arrives within 2 minutes; the page refreshes itself.',
    you: 'you',
    guest: 'Slack guest',
    guestTitle: 'This person has a guest account in Slack',
    srToday: 'today ',
    srOn: (d) => `on ${d} `,
    note: 'Times are when you showed the green “active” dot in Slack: you count as active while Slack is open and in use. In a meeting, on the phone or in deep work you may not show up here. This is not a measure of working time, and the list ranks nobody.',
    noTeamTitle: 'No team yet.',
    noTeamBody: (email) => `${email} isn’t a member of any Slack workspace connected to Activate.`,
    noTeamAdmin: ' Start by connecting a Slack workspace.',
    noTeamMember: ' Make sure you signed in with the account your team uses on Slack; if so, ask whoever shared the Activate link.',
    otherAccount: 'Sign in with another account',
  },
  log: {
    today: 'Today’s activity',
    thatDay: 'The day’s activity',
    emptyLive: 'no activity yet today',
    emptyPast: 'no activity this day',
    active: 'came online',
    away: 'went away',
  },
  person: {
    back: 'Whole team',
    total: 'Total',
    sessions: 'Sessions',
    longest: 'Longest',
    first: 'First',
    last: 'Last',
    dayTitle: 'Day',
    dayDesc: 'Midnight to midnight: when they were active on Slack',
    sessionsTitle: 'Sessions',
    noSessions: 'No sessions',
    noneToday: 'Not active on Slack yet today.',
    noneThatDay: 'Not active on Slack this day.',
    to: ' to ',
    weekTitle: 'Week',
    weekTotal: (d) => `Total ${d}`,
    yearDesc: 'Each square is a day; click one to open it',
  },
  strip: {
    none: 'Not active on Slack this day.',
    list: (n, parts) => `${plural(n, 'session', 'sessions')}: ${parts}`,
  },
  week: { notYet: 'not yet' },
  heat: {
    summary: (year, days, total) => `Active on ${days} days in ${year}, ${total} in total.`,
    weekdays: ['Mon', 'Wed', 'Fri'],
    less: 'less',
    more: 'more · 1 square = 1 day',
  },
  loading: 'Loading',
  signin: {
    errors: {
      AccessDenied: {
        title: 'This Slack account isn’t in a connected workspace.',
        body: 'Sign in with the account you use in a Slack workspace connected to Activate. Not sure? Ask whoever shared the Activate link.',
      },
      LinkExpired: {
        title: 'This sign-in link is no longer valid.',
        body: 'Links work once and for 10 minutes. Type /activate in Slack to get a new one.',
      },
      OAuthCallbackError: { title: 'Slack sign-in didn’t finish.', body: 'It may have been cancelled on Slack’s consent screen. Try again.' },
      Configuration: { title: 'Sign-in isn’t working right now.', body: 'A server setting is missing. Let your admin know.' },
    },
    fallback: { title: 'Sign-in didn’t complete.', body: 'Something went wrong. Try again; if it keeps happening, tell your admin.' },
    title: ['Who’s', 'here?'] as Pair,
    leadBefore: 'Activate shows who on your team is ',
    leadEm: 'active on Slack right now',
    leadAfter: ', and how long they’ve been active today.',
    privacy: 'Everyone sees only the Slack workspaces they belong to. No passwords: you sign in with Slack.',
    button: 'Sign in with Slack',
    fineBefore: 'On your phone? Type ',
    fineAfter: ' in any chat in the Slack app and tap the link it sends back. No password, no workspace address.',
    foot: 'Slack presence is read every 2 minutes · Showing as active on Slack is not the same as working',
    badge: ['Fresh', 'every', '2 min'] as Triple,
  },
  link: {
    title: ['Hello', 'from Slack.'] as Pair,
    lead: 'Your link is ready. One tap and you’re in; it works once and for 10 minutes.',
    button: 'Open Activate',
    missingTitle: 'The link is incomplete.',
    missingBody: 'Type /activate in Slack and open the link it sends.',
  },
  install: {
    errors: {
      access_denied: '“Cancel” was chosen on Slack’s consent screen. Start again when you’re ready.',
      invalid_state: 'The connection request expired. Start again with “Try again”.',
      not_signed_in: 'Sign in to Activate with Slack first, then connect the workspace.',
      team_not_allowed: 'This Slack workspace isn’t allowed to connect to Activate.',
      token_exchange_failed: 'Slack didn’t finish the authorisation. Try again.',
      no_code: 'Slack didn’t send an authorisation code. Try again.',
      config_error: 'A server setting is missing. Let your admin know.',
    },
    unexpected: 'Something unexpected went wrong. Try again; if it keeps happening, tell your admin.',
    failTitle: 'Not connected.',
    failLead: 'The Slack workspace wasn’t connected to Activate.',
    retry: 'Try again',
    successTitle: 'Connected!',
    successLead: 'The first data arrives within 2 minutes. Your teammates sign in with Slack and see only their own workspaces.',
  },
  notFound: {
    appTitle: 'Page not found.',
    appBody: 'There’s no person or page at this link. It may be old, or this person isn’t in one of your workspaces.',
    title: ['No such', 'page.'] as Pair,
    body: 'Nothing lives at this link. It may be old or incomplete.',
  },
  office: {
    nav: { label: 'Page', today: 'Today', office: 'Office hours' },
    status: { upcoming: 'upcoming', live: 'on now', done: 'done', partial: 'partly', missed: 'missed', excused: 'excused' },
    pct: (n) => `${n}%`,
    offPlan: (d) => `+${d} outside plan`,
    teamLine: (planned, parts) => `Today ${plural(planned, 'office hour', 'office hours')}${parts.length ? `: ${parts.join(' · ')}` : ''}`,
    teamLinePast: (d, planned, parts) => `${d}: ${plural(planned, 'office hour', 'office hours')}${parts.length ? `: ${parts.join(' · ')}` : ''}`,
    count: (n, status) => `${n} ${({ upcoming: 'upcoming', live: 'on now', done: 'done', partial: 'partly done', missed: 'missed', excused: 'excused' } as Record<BlockStatus, string>)[status]}`,
    summary: (done, over, excused, fill, left) =>
      [over ? `${done}/${over} done` : '', excused ? `${excused} excused` : '', fill == null ? '' : `${fill}% filled`, left ? `${plural(left, 'office hour', 'office hours')} to go` : '']
        .filter(Boolean)
        .join(' · '),
    weekLegend: 'pink dashed line = planned office hours',
    title: 'Office hours',
    weekNav: 'Week',
    prevWeek: 'Previous week',
    nextWeek: 'Next week',
    thisWeek: 'This week',
    goThisWeek: 'Go to this week',
    weekRange: (a, b) => `${a} – ${b}`,
    mine: 'Your week',
    theirs: (name) => `${name} · week`,
    noPlanMine: 'You have no office hours yet. Enter your weekly hours once; Activate marks them done or missed from Slack by itself.',
    noPlanOther: 'No office hours entered yet.',
    edit: 'Edit my hours',
    editOther: 'Edit hours',
    excuse: 'Add an excuse',
    team: 'Team',
    teamDesc: 'Alphabetical · click a day to open it',
    noPlanRow: 'no plan',
    emptyDay: '—',
    howTitle: 'How is it marked?',
    how: 'Active on Slack for at least 90% of an office hour counts as done, under 5 minutes as missed, anything between as partly. Short “away” moments (up to 5 minutes) count as active. A missed hour with an excuse shows as excused.',
    youDot: 'you',
    dayName: (date, today, tomorrow, yesterday, weekday, dayMonth) =>
      date === today ? `Today · ${dayMonth}` : date === tomorrow ? `Tomorrow · ${dayMonth}` : date === yesterday ? `Yesterday · ${dayMonth}` : `${weekday} · ${dayMonth}`,
    editor: {
      title: 'My office hours',
      titleOther: (name) => `${name} · office hours`,
      desc: 'Add as many hours to a day as you like. Saving applies from today; past days keep the plan they had.',
      add: '+ add hours',
      remove: 'Remove',
      from: 'From',
      to: 'To',
      off: 'no office hours',
      copyWeekdays: 'Copy Monday to weekdays',
      clearWeekend: 'Clear the weekend',
      total: (d) => `${d} a week`,
      save: 'Save',
      saving: 'Saving…',
      cancel: 'Cancel',
      saved: 'Saved. The new hours apply from today.',
      remind: 'Remind me on Slack 10 minutes before each office hour (not if I am already active or have an excuse)',
      errors: {
        step: 'Use 15-minute steps.',
        range: 'The end must be after the start.',
        overlap: 'Two hours on the same day overlap.',
        weekday: 'Invalid day.',
        forbidden: 'You cannot change this person’s hours.',
      },
    },
    excuseForm: {
      title: 'Add an excuse',
      desc: 'Pick the office hours you will miss (or missed). Everyone on the team sees it.',
      pick: 'Office hours',
      none: 'No office hours to excuse between yesterday and next week.',
      reason: 'Excuse',
      placeholder: 'e.g. I have an exam',
      send: 'Add excuse',
      sending: 'Adding…',
      sent: 'Excuse added.',
      notify: 'Also post it in the team’s Slack channel',
      had: (r) => `current excuse: “${r}”`,
      delete: 'Delete excuse',
      errors: {
        reason: 'The excuse cannot be empty and can be at most 280 characters.',
        empty: 'Pick at least one office hour.',
        block: 'That hour is no longer in the plan; reload the page.',
        forbidden: 'You cannot add an excuse for this person.',
      },
    },
    personTitle: 'Office hours',
    planTitle: 'Weekly plan',
    recentTitle: 'Last 14 days',
    recentNone: 'No office hours in the last 14 days.',
    weekTitle: 'This week’s office hours',
  },
  reconnect: {
    title: 'Activate has been updated',
    admin: 'Office hours now work in Slack too: /activate mazeret, an excuses channel and a reminder before each office hour. For these, this workspace has to be connected once more. Slack only asks to approve the new “send messages” permission; data and settings stay as they are.',
    adminButton: 'Reconnect the workspace',
    member: (admins) => `Excuses from Slack and reminders turn on once this workspace is connected again. A Slack admin can do it${admins ? `: ${admins}` : ''}.`,
    copy: 'Copy a message for the admin',
    copied: 'Copied. Paste it to the admin in Slack.',
    message: (link) => `Hi! Activate has been updated: office hours now work in Slack too (/activate mazeret, an excuses channel, reminders before each office hour). For this the workspace has to be connected once more. Open this page and press “Reconnect the workspace”; Slack will only ask for the send-messages permission: ${link}`,
  },
  tour: {
    label: 'What’s new tour',
    introKicker: 'New',
    introTitle: 'Office hours',
    introBody: 'Your office hours now live in Activate and mark themselves. Shall I show you where everything is, in 6 steps?',
    start: 'Start the tour',
    later: 'Not now',
    back: 'Back',
    next: 'Next',
    done: 'Done',
    skip: 'Close the tour',
    step: (i, n) => `${i}/${n}`,
    replay: 'Show what’s new',
    steps: {
      tab: ['Office hours live here', 'Enter your weekly office hours once. Activate looks at your Slack activity and marks each one done, partly done or missed by itself.'],
      week: ['Your week', 'The state of every office hour. Being active for 90% of one counts as done; time worked outside the plan is shown too.'],
      edit: ['Enter your hours here', 'Add as many hours to a day as you like; weekdays and weekends can differ. The Slack reminder 10 minutes before an office hour is turned off on this page too.'],
      excuse: ['Can’t make it? Add an excuse', 'Pick several hours and write one reason, ahead of time or after. The team sees it, and it can go to the Slack channel as well.'],
      team: ['The team’s week', 'Who did which office hour, at a glance. Click a day to open its details.'],
      slack: ['Works from Slack too', 'Type /activate mazeret in Slack: the same window opens, pick your hours and write the reason. /activate yardım lists every command.'],
    },
  },
  error: {
    title: 'Something broke.',
    body: 'An error happened while loading the page. Your data is safe; trying again usually works.',
    code: (c) => ` (code: ${c})`,
  },
};

const MESSAGES: Record<Locale, Messages> = { tr, en: enMessages };

export function messages(locale: Locale): Messages {
  return MESSAGES[locale];
}
