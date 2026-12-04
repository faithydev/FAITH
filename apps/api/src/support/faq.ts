/**
 * What the support bot says when Claude is not configured or does not answer: short help topics
 * found by keywords, in Uzbek, Russian and English (other languages get English). Each answer
 * says where in FAITH to go; none asks for a password, a code or a card number.
 */
type Lang = 'uz' | 'ru' | 'en';
type Topic = { words: RegExp; answer: Record<Lang, string> };

const TOPICS: Topic[] = [
  {
    words: /to['ʻ‘’]?lov|karta|chek|kvitans|pul o['ʻ‘’]?tkaz|оплат|карт|чек|перевод|pay|card|receipt|transfer/i,
    answer: {
      uz: "To'lov shunday ishlaydi: Pro yoki kursni tanlaysiz, to'lov sahifasida FAITH kartasi va aniq summa chiqadi. Shu summani o'tkazib, chek rasmini o'sha sahifaga yuklaysiz. Xodimlar chekni tekshirib tasdiqlaydi — odatda bir necha soat ichida — va kirish o'zi ochiladi. Karta raqami, SMS kod yoki parolingizni chatga hech qachon yozmang.",
      ru: 'Оплата: выберите Pro или курс — на странице оплаты будет карта FAITH и точная сумма. Переведите сумму и загрузите фото чека на той же странице. Сотрудники проверят чек (обычно за несколько часов), и доступ откроется сам. Никогда не пишите в чат номер карты, SMS-код или пароль.',
      en: 'How paying works: choose Pro or a course, and the payment page shows the FAITH card and the exact amount. Transfer that amount and upload a photo of the receipt on the same page. Staff check it (usually within a few hours) and access opens by itself. Never type a card number, SMS code or password in this chat.',
    },
  },
  {
    words: /\bpro\b|obuna|tarif|подписк|тариф|subscri|plan/i,
    answer: {
      uz: "Pro obuna Sozlamalar → Tariflar bo'limida. Tarifni tanlab, karta orqali to'laysiz va chekni yuklaysiz; tasdiqlangach barcha ish joylari ochiladi.",
      ru: 'Подписка Pro — в Настройки → Тарифы. Выберите тариф, оплатите переводом на карту и загрузите чек; после подтверждения откроются все рабочие пространства.',
      en: 'Pro is under Settings → Plans. Pick a plan, pay by card transfer and upload the receipt; once confirmed, every workspace opens.',
    },
  },
  {
    words: /tasdiq|hujjat|pasport|verif|верифик|документ|паспорт|подтвержд|identity|document|passport/i,
    answer: {
      uz: "Shaxsni tasdiqlash: Sozlamalar → Tasdiqlash. Pasport yoki ID karta va uni ushlab tushgan selfi yuklanadi. Tashkilotlar davlat ro'yxatidan o'tganlik guvohnomasi yoki litsenziyasini yuklaydi. Hujjatlar avtomatik tekshiruvdan o'tadi, so'ng xodim ko'rib chiqadi — odatda 1–2 ish kuni.",
      ru: 'Верификация: Настройки → Верификация. Загрузите паспорт или ID-карту и селфи с документом. Организации загружают свидетельство о регистрации или лицензию. Документы проходят автоматическую проверку, затем их смотрит сотрудник — обычно 1–2 рабочих дня.',
      en: 'Verification: Settings → Verification. Upload your passport or ID card and a selfie holding it. Organizations upload their registration certificate or licence. Documents are checked automatically, then a reviewer decides — usually within 1–2 business days.',
    },
  },
  {
    words: /universitet|kampus|talaba|o['ʻ‘’]?qituvchi|университет|кампус|студент|преподав|universit|campus|student|teacher/i,
    answer: {
      uz: "Universitet yoki o'quv markazi: Kampus → Ro'yxatdan o'tkazish. Tashkilot ma'lumotlari va brendini kiriting, litsenziya yoki guvohnomani yuklang. Tasdiqlangach talabalar uchun loginlar yaratasiz (yoki qo'shilish kodini berasiz), kurslar, yangiliklar, tadbirlar va musobaqalar e'lon qilasiz.",
      ru: 'Университет или учебный центр: Кампус → Регистрация. Заполните данные и бренд, загрузите лицензию или свидетельство. После подтверждения создавайте логины студентам (или дайте код вступления), публикуйте курсы, новости, мероприятия и конкурсы.',
      en: 'A university or learning centre: Campus → Register. Fill in the details and brand, and upload the licence or certificate. Once verified, create student logins (or share a join code) and publish courses, news, events and competitions.',
    },
  },
  {
    words: /pul yech|daromad|payout|вывод|выплат|заработ|withdraw|earning/i,
    answer: {
      uz: "Daromadni yechish: Sotuvchi → To'lovlar. Avval shaxsingiz (yoki tashkilotingiz) tasdiqlangan bo'lishi kerak. Karta ma'lumotini kiritib so'rov yuborasiz, moliya bo'limi tasdiqlab o'tkazadi.",
      ru: 'Вывод заработка: Продавец → Выплаты. Сначала нужна верификация личности (или организации). Укажите карту и отправьте запрос — финансовый отдел подтвердит и переведёт.',
      en: 'Withdrawing earnings: Seller → Payouts. Your identity (or organization) must be verified first. Enter your card and send a request; finance approves and pays it.',
    },
  },
  {
    words: /parol|kira olmay|login|пароль|войти|вход|password|sign in|log in/i,
    answer: {
      uz: "Kirish sahifasidagi «Parolni unutdingizmi?» havolasi orqali yangi parol o'rnating. Talaba loginlarini universitet administratori qayta tiklaydi. Parolingizni hech kimga, jumladan bizga ham aytmang.",
      ru: 'Восстановите пароль по ссылке «Забыли пароль?» на странице входа. Логины студентов сбрасывает администратор университета. Никому не сообщайте пароль — даже нам.',
      en: "Use “Forgot password?” on the sign-in page to set a new one. Student logins are reset by the university's admin. Never share your password with anyone, us included.",
    },
  },
  {
    words: /qaytar|bekor|возврат|отмен|refund|cancel/i,
    answer: {
      uz: "Qaytarish: Xaridlar → buyurtmani ochib «Qaytarish so'rovi» tugmasini bosing. Sotuvchi va xodimlar ko'rib chiqadi.",
      ru: 'Возврат: Покупки → откройте заказ и нажмите «Запросить возврат». Продавец и сотрудники рассмотрят запрос.',
      en: 'Refunds: Purchases → open the order and press “Request a refund”. The seller and staff review it.',
    },
  },
  {
    words: /uchrashuv|efir|jonli|kamera|mikrofon|встреч|эфир|камер|микрофон|meeting|live|stream|camera|microphone/i,
    answer: {
      uz: "Uchrashuv va jonli efirlar ish joyidagi «Uchrashuvlar» va «Efirlar» bo'limida. Kamera yoki mikrofon ishlamasa, brauzer manzil satridagi qulf belgisidan ruxsat bering va sahifani yangilang.",
      ru: 'Встречи и эфиры — в разделах «Встречи» и «Эфиры». Если камера или микрофон не работают, разрешите доступ через значок замка в адресной строке и обновите страницу.',
      en: 'Meetings and live streams are under Meetings and Live in your workspace. If the camera or microphone does not start, allow it from the lock icon in the address bar and reload.',
    },
  },
  {
    words: /video|yukla|загруз|upload/i,
    answer: {
      uz: "Video yuklash: Videolar → Yuklash. MP4 fayl, 300 MB gacha. Kim ko'rishini tanlaysiz: hamma, faqat havola orqali yoki faqat tashkilot a'zolari.",
      ru: 'Загрузка видео: Видео → Загрузить. Файл MP4 до 300 МБ. Выберите, кто видит: все, только по ссылке или только члены организации.',
      en: 'Uploading video: Videos → Upload. An MP4 up to 300 MB. Choose who can watch: everyone, only people with the link, or only your organization’s members.',
    },
  },
];

/**
 * The help chat's button that asks for a person, exactly as the web app labels it in each
 * interface language (`support.handoff` in apps/web/src/messages). The assistant names it by
 * this label, so what it says matches what the person sees.
 */
export const BUTTON: Record<string, string> = {
  uz: 'Operator bilan gaplashish',
  ru: 'Связаться с оператором',
  en: 'Talk to a person',
  tr: 'Operatörle konuş',
  kk: 'Оператормен сөйлесу',
  ar: 'تحدث مع موظف الدعم',
  zh: '联系人工客服',
  es: 'Hablar con una persona',
};

export const button = (locale: string) => BUTTON[locale] ?? BUTTON.en!;

const NO_MATCH: Record<Lang, (b: string) => string> = {
  uz: (b) => `Bu savolga aniq javob topa olmadim. Pastdagi «${b}» tugmasini bosing — xodim ulanadi, ungacha men shu yerdaman.`,
  ru: (b) => `Не нашёл точного ответа. Нажмите «${b}» внизу — подключится сотрудник, а я пока буду здесь.`,
  en: (b) => `I couldn't find an exact answer. Press “${b}” below and someone from the team will join; I'll stay with you until then.`,
};

const GREETINGS: Record<Lang, (b: string) => string> = {
  uz: (b) => `Salom! Men FAITH yordamchisiman. Savolingizni yozing — darhol javob beraman. Odam bilan gaplashmoqchi bo'lsangiz, pastdagi «${b}» tugmasini bosing yoki «operator» deb yozing.`,
  ru: (b) => `Здравствуйте! Я помощник FAITH. Напишите вопрос — отвечу сразу. Чтобы поговорить с человеком, нажмите «${b}» внизу или напишите «оператор».`,
  en: (b) => `Hi! I'm the FAITH assistant. Ask anything and I'll answer right away. To talk to a person, press “${b}” below or type “operator”.`,
};

/** The assistant's first message, naming the button as it reads in the person's interface language. */
export const greeting = (locale: string) => GREETINGS[lang(locale)](button(locale));

/**
 * The person asks for a human in words ("operator kerak", "позовите оператора", "talk to a
 * person"). That does what the button does, so nobody has to find the button first. A plain
 * mention of staff in a question ("xodimlar qachon tasdiqlaydi?") does not count.
 */
const ASKS_FOR_PERSON = new RegExp([
  'operat(?:or|ör)', 'operador', 'оператор',
  'odam bilan', 'odamga ula', 'inson bilan', 'xodim bilan', 'xodimga ula', 'admin bilan', 'jonli (?:odam|xodim)',
  'одам билан', 'ходим билан',
  'с человеком', 'живо(?:й|го|м) человек', 'с сотрудником', 'менеджер',
  '\\bhuman\\b', 'real person', 'live agent', 'talk to (?:a (?:person|human|real)|someone|somebody)', 'customer (?:service|support)',
  'temsilci', 'canlı destek', 'insanla', 'müşteri hizmetleri',
  'адаммен', 'қызметкермен',
  '人工客服', '转人工', '人工服务', '客服', '真人',
  'موظف الدعم', 'مع موظف', 'بشري', 'شخص حقيقي', 'خدمة العملاء',
  'humano', 'con una persona', 'con un agente', 'hablar con alguien',
].join('|'), 'i');

export const asksForPerson = (text: string) => ASKS_FOR_PERSON.test(text);

export const HANDOFF: Record<Lang, string> = {
  uz: "So'rovingiz operatorlarga yuborildi. Kim bo'sh bo'lsa, shu yerga ulanadi. Ungacha savollaringizga men javob berib turaman.",
  ru: 'Запрос передан операторам — первый свободный подключится здесь. А пока я продолжу отвечать на вопросы.',
  en: "Your request has gone to the team; the first one free will join here. Until then I'll keep answering.",
};

export const JOINED: Record<Lang, (name: string) => string> = {
  uz: (n) => `${n} suhbatga qo'shildi.`,
  ru: (n) => `${n} присоединился к чату.`,
  en: (n) => `${n} joined the chat.`,
};

export const CLOSED: Record<Lang, string> = {
  uz: 'Suhbat yakunlandi. Yordam sifatini baholang.',
  ru: 'Чат завершён. Оцените, пожалуйста, помощь.',
  en: 'The chat has ended. Please rate the help you got.',
};

export const lang = (locale: string): Lang => (locale === 'uz' || locale === 'ru' ? locale : locale === 'kk' ? 'ru' : 'en');

export function faqAnswer(locale: string, text: string) {
  const l = lang(locale);
  const t = TOPICS.find((x) => x.words.test(text));
  return t ? t.answer[l] : NO_MATCH[l](button(locale));
}
