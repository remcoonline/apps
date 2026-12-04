/**
 * Every user-facing string lives here, in English and Spanish.
 * Check labels and fixes are keyed by check id (see lib/scoring.ts).
 * To add a language: copy the `en` block, translate it, and add the code to `LANGS`.
 */

export const LANGS = ['en', 'es'] as const;
export type Lang = (typeof LANGS)[number];

export type CheckId =
  | 'crawler_gptbot'
  | 'crawler_oai_searchbot'
  | 'crawler_claudebot'
  | 'crawler_perplexitybot'
  | 'crawler_google_extended'
  | 'llms_txt'
  | 'question_headings'
  | 'faq_section'
  | 'location_in_title'
  | 'word_count'
  | 'direct_answer'
  | 'jsonld_present'
  | 'business_schema'
  | 'faq_schema'
  | 'same_as'
  | 'open_graph'
  | 'https'
  | 'sitemap'
  | 'canonical'
  | 'about_link'
  | 'maps_link'
  | 'contact_info';

export type CategoryId = 'crawler' | 'content' | 'schema' | 'trust';
export type BandId = 'red' | 'yellow' | 'green';
export type ScanErrorCode =
  | 'invalid_url'
  | 'blocked_address'
  | 'dns_failed'
  | 'timeout'
  | 'unreachable'
  | 'site_blocked'
  | 'not_html'
  | 'rate_limited'
  | 'server_error';
export type StepId = 'homepage' | 'robots' | 'llms' | 'sitemap' | 'scoring';

interface CheckText {
  label: string;
  fix: string;
}

export interface Messages {
  meta: { title: string; description: string };
  brand: string;
  langToggle: string;
  langName: string;
  hero: {
    headline: string;
    sub: string;
    inputLabel: string;
    placeholder: string;
    button: string;
    note: string;
    engines: string;
  };
  loading: { title: string; steps: Record<StepId, string>; progress: string };
  results: {
    scoreFor: string;
    outOf: string;
    bands: Record<BandId, { label: string; summary: string }>;
    categories: Record<CategoryId, string>;
    points: string;
    status: { pass: string; fail: string; unknown: string };
    evidence: string;
    howToFix: string;
    showChecks: string;
    hideChecks: string;
    topFixesTitle: string;
    topFixesSub: string;
    noFixes: string;
    worth: string;
    announce: string;
  };
  lead: {
    title: string;
    sub: string;
    name: string;
    email: string;
    phone: string;
    optional: string;
    smsConsent: string;
    privacy: string;
    terms: string;
    submit: string;
    sending: string;
    success: string;
    error: string;
    errors: { name: string; email: string; phone: string; phoneForSms: string };
  };
  cta: { title: string; sub: string; button: string };
  again: string;
  errors: Record<ScanErrorCode, string> & { title: string; tryAgain: string };
  footer: string;
  checks: Record<CheckId, CheckText>;
}

const en: Messages = {
  meta: {
    title: 'AI Visibility Score — Can AI find your business?',
    description:
      'Free 10-second scan. See how ready your website is to be named by ChatGPT, Gemini, Google AI Overviews and Perplexity.',
  },
  brand: 'AI Lead Finders',
  langToggle: 'Español',
  langName: 'English',
  hero: {
    headline: 'Can AI find your business?',
    sub: 'Get a free 0–100 score that shows how ready your website is to be recommended by AI.',
    inputLabel: 'Your website',
    placeholder: 'yourwebsite.com',
    button: 'Run my free scan',
    note: 'No email needed. About 10 seconds.',
    engines: 'Checks readiness for ChatGPT, Gemini, Google AI Overviews and Perplexity.',
  },
  loading: {
    title: 'Scanning your site…',
    steps: {
      homepage: 'Reading your homepage',
      robots: 'Checking which AI bots can visit',
      llms: 'Looking for llms.txt',
      sitemap: 'Finding your sitemap',
      scoring: 'Adding up your score',
    },
    progress: 'Scan progress',
  },
  results: {
    scoreFor: 'AI Visibility Score for',
    outOf: 'out of 100',
    bands: {
      red: {
        label: 'Invisible to AI',
        summary: 'AI tools will struggle to find and name your business. The good news: most fixes are quick.',
      },
      yellow: {
        label: 'Partly visible',
        summary: 'AI can find some of your info, but competitors with clearer sites will be named first.',
      },
      green: {
        label: 'AI-ready',
        summary: 'Your site gives AI what it needs. Keep it fresh to stay ahead.',
      },
    },
    categories: {
      crawler: 'AI Crawler Access',
      content: 'Local Answer Content',
      schema: 'Structured Data',
      trust: 'Trust & Local Signals',
    },
    points: 'pts',
    status: { pass: 'Pass', fail: 'Fail', unknown: "Couldn't check" },
    evidence: 'What we found',
    howToFix: 'How to fix',
    showChecks: 'Show all checks',
    hideChecks: 'Hide checks',
    topFixesTitle: 'Your top 3 fixes',
    topFixesSub: 'These will raise your score the most.',
    noFixes: 'Nothing big to fix. Nice work!',
    worth: 'Worth',
    announce: 'Scan complete. Your score is {score} out of 100: {band}.',
  },
  lead: {
    title: 'Email me the full report',
    sub: 'Get every check and a step-by-step fix list in your inbox.',
    name: 'Your name',
    email: 'Email',
    phone: 'Mobile phone',
    optional: '(optional)',
    smsConsent:
      'Yes, text me about my AI Visibility report and services from AI Lead Finders at the number above. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out or HELP for help. Consent is not a condition of purchase.',
    privacy: 'Privacy Policy',
    terms: 'Terms',
    submit: 'Send my report',
    sending: 'Sending…',
    success: 'Done! Check your inbox in a few minutes.',
    error: "Sorry, that didn't go through. Please try again.",
    errors: {
      name: 'Please enter your name.',
      email: 'Please enter a valid email.',
      phone: 'Please enter a valid phone number.',
      phoneForSms: 'Add your mobile number to get texts.',
    },
  },
  cta: {
    title: 'Want us to fix it for you?',
    sub: 'Book a free 15-minute AI audit. We will show you exactly what to change.',
    button: 'Book my free AI audit',
  },
  again: 'Scan another site',
  errors: {
    title: "We couldn't scan that site",
    tryAgain: 'Try again',
    invalid_url: 'That does not look like a website address. Try something like yourwebsite.com.',
    blocked_address: 'That address is private or not allowed. Please enter a public website.',
    dns_failed: "We couldn't find that website. Check the spelling and try again.",
    timeout: 'The site took too long to answer. It may be slow or down. Please try again in a minute.',
    unreachable: "We couldn't connect to that site. It may be down right now.",
    site_blocked: 'The site blocked our scanner or returned an error page.',
    not_html: "That address didn't return a web page.",
    rate_limited: "You've run a lot of scans. Please wait an hour and try again.",
    server_error: 'Something went wrong on our side. Please try again.',
  },
  footer: 'A free tool by AI Lead Finders.',
  checks: {
    crawler_gptbot: {
      label: 'ChatGPT’s crawler (GPTBot) is allowed',
      fix: 'Edit your robots.txt so it does not block GPTBot. Remove any “Disallow: /” under “User-agent: GPTBot”.',
    },
    crawler_oai_searchbot: {
      label: 'ChatGPT Search (OAI-SearchBot) is allowed',
      fix: 'Allow OAI-SearchBot in robots.txt so ChatGPT Search can show and link your site.',
    },
    crawler_claudebot: {
      label: 'Claude (ClaudeBot) is allowed',
      fix: 'Allow ClaudeBot in robots.txt so Claude can read your site.',
    },
    crawler_perplexitybot: {
      label: 'Perplexity (PerplexityBot) is allowed',
      fix: 'Allow PerplexityBot in robots.txt so Perplexity can cite your site.',
    },
    crawler_google_extended: {
      label: 'Google Gemini (Google-Extended) is allowed',
      fix: 'Remove any block on Google-Extended in robots.txt so Gemini can use your content.',
    },
    llms_txt: {
      label: 'You have an llms.txt file',
      fix: 'Add a plain-text file at yoursite.com/llms.txt that says who you are, what you do and where you work.',
    },
    question_headings: {
      label: 'At least 3 question headings',
      fix: 'Add headings that ask what clients ask, like “How much is my home worth in Newark?”',
    },
    faq_section: {
      label: 'FAQ section on your homepage',
      fix: 'Add a Frequently Asked Questions section with 5–8 real client questions.',
    },
    location_in_title: {
      label: 'City or state in your title or main heading',
      fix: 'Put your city and state in your page title and main heading, like “Realtor in Paterson, NJ”.',
    },
    word_count: {
      label: '600+ words of real text',
      fix: 'Add more helpful text to your homepage. Aim for 600+ words about your services and your area.',
    },
    direct_answer: {
      label: 'Short, direct answer under a question',
      fix: 'Right under a question heading, answer it in 1–2 plain sentences (40–300 characters).',
    },
    jsonld_present: {
      label: 'Structured data (JSON-LD) on the page',
      fix: 'Add JSON-LD structured data so AI can read your business facts. A web designer can add it in minutes.',
    },
    business_schema: {
      label: 'Business schema (RealEstateAgent, LocalBusiness or Organization)',
      fix: 'Add RealEstateAgent or LocalBusiness schema with your name, phone, address and service area.',
    },
    faq_schema: {
      label: 'FAQPage schema',
      fix: 'Mark up your FAQ section with FAQPage schema so AI can lift your answers word for word.',
    },
    same_as: {
      label: 'Social and profile links in schema (sameAs)',
      fix: 'List your Google, Zillow, Facebook and LinkedIn profiles in your schema “sameAs” field.',
    },
    open_graph: {
      label: 'Open Graph title, description and image',
      fix: 'Add og:title, og:description and og:image tags so your links show a clean preview.',
    },
    https: {
      label: 'Site uses HTTPS',
      fix: 'Turn on HTTPS (a free SSL certificate) and send all http visitors to https.',
    },
    sitemap: {
      label: 'Sitemap is reachable',
      fix: 'Publish a sitemap at /sitemap.xml and list it in robots.txt.',
    },
    canonical: {
      label: 'Canonical tag',
      fix: 'Add a canonical tag so search and AI engines know the main address of each page.',
    },
    about_link: {
      label: 'Link to an About page',
      fix: 'Add an About page about you, your experience and your area, and link to it from the homepage.',
    },
    maps_link: {
      label: 'Link to Google Maps or your Google Business Profile',
      fix: 'Link to your Google Business Profile or Google Maps listing from your homepage.',
    },
    contact_info: {
      label: 'Phone and street address (or license number) visible',
      fix: 'Show your phone number and office address (or license number) on the homepage as plain text.',
    },
  },
};

const es: Messages = {
  meta: {
    title: 'Puntaje de Visibilidad en IA — ¿La IA puede encontrar tu negocio?',
    description:
      'Escaneo gratis de 10 segundos. Mira qué tan listo está tu sitio para que ChatGPT, Gemini, Google AI Overviews y Perplexity te recomienden.',
  },
  brand: 'AI Lead Finders',
  langToggle: 'English',
  langName: 'Español',
  hero: {
    headline: '¿La IA puede encontrar tu negocio?',
    sub: 'Recibe un puntaje gratis de 0 a 100 que muestra qué tan listo está tu sitio para que la IA te recomiende.',
    inputLabel: 'Tu sitio web',
    placeholder: 'tusitioweb.com',
    button: 'Hacer mi escaneo gratis',
    note: 'No pedimos tu email. Toma unos 10 segundos.',
    engines: 'Revisa si estás listo para ChatGPT, Gemini, Google AI Overviews y Perplexity.',
  },
  loading: {
    title: 'Escaneando tu sitio…',
    steps: {
      homepage: 'Leyendo tu página principal',
      robots: 'Revisando qué bots de IA pueden entrar',
      llms: 'Buscando llms.txt',
      sitemap: 'Buscando tu sitemap',
      scoring: 'Sumando tu puntaje',
    },
    progress: 'Progreso del escaneo',
  },
  results: {
    scoreFor: 'Puntaje de Visibilidad en IA para',
    outOf: 'de 100',
    bands: {
      red: {
        label: 'Invisible para la IA',
        summary: 'A la IA le costará encontrar y nombrar tu negocio. Lo bueno: casi todo se arregla rápido.',
      },
      yellow: {
        label: 'Parcialmente visible',
        summary: 'La IA encuentra parte de tu información, pero tus competidores con sitios más claros saldrán primero.',
      },
      green: {
        label: 'Listo para la IA',
        summary: 'Tu sitio le da a la IA lo que necesita. Mantenlo actualizado para seguir adelante.',
      },
    },
    categories: {
      crawler: 'Acceso de bots de IA',
      content: 'Contenido local con respuestas',
      schema: 'Datos estructurados',
      trust: 'Confianza y señales locales',
    },
    points: 'pts',
    status: { pass: 'Bien', fail: 'Falla', unknown: 'No se pudo revisar' },
    evidence: 'Lo que encontramos',
    howToFix: 'Cómo arreglarlo',
    showChecks: 'Ver todas las revisiones',
    hideChecks: 'Ocultar revisiones',
    topFixesTitle: 'Tus 3 arreglos principales',
    topFixesSub: 'Estos subirán más tu puntaje.',
    noFixes: 'No hay nada grande que arreglar. ¡Buen trabajo!',
    worth: 'Vale',
    announce: 'Escaneo terminado. Tu puntaje es {score} de 100: {band}.',
  },
  lead: {
    title: 'Envíame el reporte completo',
    sub: 'Recibe todas las revisiones y una lista de arreglos paso a paso en tu correo.',
    name: 'Tu nombre',
    email: 'Correo electrónico',
    phone: 'Teléfono celular',
    optional: '(opcional)',
    smsConsent:
      'Sí, envíenme mensajes de texto de AI Lead Finders sobre mi reporte de Visibilidad en IA y sus servicios al número de arriba. La frecuencia de mensajes varía. Pueden aplicar tarifas de mensajes y datos. Responde STOP para cancelar o HELP para ayuda. El consentimiento no es condición de compra.',
    privacy: 'Política de privacidad',
    terms: 'Términos',
    submit: 'Enviar mi reporte',
    sending: 'Enviando…',
    success: '¡Listo! Revisa tu correo en unos minutos.',
    error: 'Lo sentimos, no se pudo enviar. Inténtalo de nuevo.',
    errors: {
      name: 'Escribe tu nombre.',
      email: 'Escribe un correo válido.',
      phone: 'Escribe un número de teléfono válido.',
      phoneForSms: 'Agrega tu celular para recibir mensajes.',
    },
  },
  cta: {
    title: '¿Quieres que lo arreglemos por ti?',
    sub: 'Agenda una auditoría de IA gratis de 15 minutos. Te mostramos exactamente qué cambiar.',
    button: 'Agendar mi auditoría de IA gratis',
  },
  again: 'Escanear otro sitio',
  errors: {
    title: 'No pudimos escanear ese sitio',
    tryAgain: 'Intentar de nuevo',
    invalid_url: 'Eso no parece una dirección web. Prueba algo como tusitioweb.com.',
    blocked_address: 'Esa dirección es privada o no está permitida. Escribe un sitio web público.',
    dns_failed: 'No encontramos ese sitio. Revisa cómo está escrito e inténtalo otra vez.',
    timeout: 'El sitio tardó demasiado en responder. Puede estar lento o caído. Inténtalo en un minuto.',
    unreachable: 'No pudimos conectar con ese sitio. Puede estar caído ahora.',
    site_blocked: 'El sitio bloqueó nuestro escáner o mostró una página de error.',
    not_html: 'Esa dirección no devolvió una página web.',
    rate_limited: 'Has hecho muchos escaneos. Espera una hora e inténtalo de nuevo.',
    server_error: 'Algo salió mal de nuestro lado. Inténtalo de nuevo.',
  },
  footer: 'Una herramienta gratis de AI Lead Finders.',
  checks: {
    crawler_gptbot: {
      label: 'El bot de ChatGPT (GPTBot) tiene permiso',
      fix: 'Edita tu robots.txt para no bloquear a GPTBot. Quita cualquier “Disallow: /” bajo “User-agent: GPTBot”.',
    },
    crawler_oai_searchbot: {
      label: 'ChatGPT Search (OAI-SearchBot) tiene permiso',
      fix: 'Permite OAI-SearchBot en robots.txt para que ChatGPT Search muestre y enlace tu sitio.',
    },
    crawler_claudebot: {
      label: 'Claude (ClaudeBot) tiene permiso',
      fix: 'Permite ClaudeBot en robots.txt para que Claude pueda leer tu sitio.',
    },
    crawler_perplexitybot: {
      label: 'Perplexity (PerplexityBot) tiene permiso',
      fix: 'Permite PerplexityBot en robots.txt para que Perplexity cite tu sitio.',
    },
    crawler_google_extended: {
      label: 'Google Gemini (Google-Extended) tiene permiso',
      fix: 'Quita cualquier bloqueo a Google-Extended en robots.txt para que Gemini use tu contenido.',
    },
    llms_txt: {
      label: 'Tienes un archivo llms.txt',
      fix: 'Agrega un archivo de texto en tusitio.com/llms.txt que diga quién eres, qué haces y dónde trabajas.',
    },
    question_headings: {
      label: 'Al menos 3 títulos en forma de pregunta',
      fix: 'Agrega títulos con las preguntas de tus clientes, como “¿Cuánto vale mi casa en Newark?”',
    },
    faq_section: {
      label: 'Sección de preguntas frecuentes',
      fix: 'Agrega una sección de Preguntas Frecuentes con 5 a 8 preguntas reales de clientes.',
    },
    location_in_title: {
      label: 'Ciudad o estado en el título o encabezado principal',
      fix: 'Pon tu ciudad y estado en el título y encabezado principal, como “Realtor en Paterson, NJ”.',
    },
    word_count: {
      label: 'Más de 600 palabras de texto real',
      fix: 'Agrega más texto útil a tu página principal. Apunta a 600+ palabras sobre tus servicios y tu zona.',
    },
    direct_answer: {
      label: 'Respuesta corta y directa bajo una pregunta',
      fix: 'Justo bajo cada pregunta, respóndela en 1 o 2 oraciones simples (40 a 300 caracteres).',
    },
    jsonld_present: {
      label: 'Datos estructurados (JSON-LD) en la página',
      fix: 'Agrega datos estructurados JSON-LD para que la IA lea los datos de tu negocio. Un diseñador lo hace en minutos.',
    },
    business_schema: {
      label: 'Schema de negocio (RealEstateAgent, LocalBusiness u Organization)',
      fix: 'Agrega schema RealEstateAgent o LocalBusiness con tu nombre, teléfono, dirección y zona de servicio.',
    },
    faq_schema: {
      label: 'Schema FAQPage',
      fix: 'Marca tu sección de preguntas con schema FAQPage para que la IA use tus respuestas tal cual.',
    },
    same_as: {
      label: 'Enlaces a redes y perfiles en el schema (sameAs)',
      fix: 'Pon tus perfiles de Google, Zillow, Facebook y LinkedIn en el campo “sameAs” de tu schema.',
    },
    open_graph: {
      label: 'Título, descripción e imagen Open Graph',
      fix: 'Agrega las etiquetas og:title, og:description y og:image para que tus enlaces se vean bien.',
    },
    https: {
      label: 'El sitio usa HTTPS',
      fix: 'Activa HTTPS (un certificado SSL gratis) y envía todas las visitas http a https.',
    },
    sitemap: {
      label: 'Se puede abrir el sitemap',
      fix: 'Publica un sitemap en /sitemap.xml y ponlo en tu robots.txt.',
    },
    canonical: {
      label: 'Etiqueta canonical',
      fix: 'Agrega una etiqueta canonical para indicar la dirección principal de cada página.',
    },
    about_link: {
      label: 'Enlace a una página “Sobre nosotros”',
      fix: 'Crea una página sobre ti, tu experiencia y tu zona, y enlázala desde la página principal.',
    },
    maps_link: {
      label: 'Enlace a Google Maps o tu Perfil de Negocio de Google',
      fix: 'Enlaza tu Perfil de Negocio de Google o tu ficha de Google Maps desde la página principal.',
    },
    contact_info: {
      label: 'Teléfono y dirección (o número de licencia) visibles',
      fix: 'Muestra tu teléfono y la dirección de tu oficina (o tu número de licencia) como texto en la página principal.',
    },
  },
};

export const messages: Record<Lang, Messages> = { en, es };

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as readonly string[]).includes(v);
}

export function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}
