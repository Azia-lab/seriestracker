(function () {
  "use strict";

  const PUBLIC_KEY = "8vwimOMvzELrIh5mg";
  const SERVICE_ID = "service_vnstc07";
  const CONTACT_TEMPLATE_ID = "template_62w2y5l";
  const REPORT_TEMPLATE_ID = "template_etew441";
  const SUPPORT_EMAIL = "azia.contact@gmail.com";

  const contactTypeLabels = Object.freeze({
    general: "استفسار عام",
    suggestion: "اقتراح",
    account: "مشكلة في الحساب",
    technical: "مشكلة تقنية",
    other: "أخرى",
  });

  const issueTypeLabels = Object.freeze({
    login: "مشكلة في تسجيل الدخول",
    signup: "مشكلة في إنشاء الحساب",
    search: "مشكلة في البحث",
    watchlist: "مشكلة في قائمة المشاهدة",
    favorites: "مشكلة في المفضلة",
    "series-data": "بيانات مسلسل غير صحيحة",
    design: "مشكلة في التصميم",
    other: "أخرى",
  });

  const pageLabels = Object.freeze({
    home: "الرئيسية",
    discover: "اكتشف",
    list: "قائمتي",
    favorites: "المفضلة",
    search: "صفحة البحث",
    login: "تسجيل الدخول",
    signup: "إنشاء الحساب",
    other: "أخرى",
  });

  function normalizeText(value, maximumLength = 5000) {
    return String(value ?? "")
      .normalize("NFKC")
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .trim()
      .slice(0, maximumLength);
  }

  function formatCurrentTime() {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const value = new Intl.DateTimeFormat("ar-SA", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
    }).format(new Date());
    return `${value} (${timeZone})`;
  }

  function getBrowserName(userAgent) {
    const brands = window.navigator.userAgentData?.brands || [];
    const brand = brands.find((item) => !/not.?a.?brand/i.test(item.brand));
    if (brand) return `${brand.brand} ${brand.version}`;
    if (/Edg\//.test(userAgent)) return "Microsoft Edge";
    if (/OPR\//.test(userAgent)) return "Opera";
    if (/Firefox\//.test(userAgent)) return "Firefox";
    if (/Chrome\//.test(userAgent)) return "Google Chrome";
    if (/Safari\//.test(userAgent) && !/Chrome\//.test(userAgent)) return "Safari";
    return "غير معروف";
  }

  function getOperatingSystem(userAgent) {
    const platform = normalizeText(
      window.navigator.userAgentData?.platform || window.navigator.platform,
      120
    );
    if (/Windows/i.test(platform) || /Windows NT/i.test(userAgent)) return "Windows";
    if (/Android/i.test(userAgent)) return "Android";
    if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS";
    if (/Mac/i.test(platform) || /Mac OS X/i.test(userAgent)) return "macOS";
    if (/Linux/i.test(platform) || /Linux/i.test(userAgent)) return "Linux";
    return platform || "غير معروف";
  }

  function getTechnicalDetails(sourceUrl, sentAt) {
    const userAgent = normalizeText(window.navigator.userAgent, 500);
    const browser = getBrowserName(userAgent);
    const operatingSystem = getOperatingSystem(userAgent);
    const screenResolution = `${window.screen.width} × ${window.screen.height}`;
    const currentUrl = normalizeText(sourceUrl || window.location.href, 2048);

    return {
      browser,
      Browser: browser,
      operating_system: operatingSystem,
      operatingSystem,
      os: operatingSystem,
      "Operating System": operatingSystem,
      screen_resolution: screenResolution,
      screenResolution,
      "Screen Resolution": screenResolution,
      current_url: currentUrl,
      currentUrl,
      "Current URL": currentUrl,
      current_time: sentAt,
      currentTime: sentAt,
      "Current Time": sentAt,
      user_agent: userAgent,
      userAgent,
      "User Agent": userAgent,
    };
  }

  function getErrorMessage(error) {
    const status = Number(error?.status);
    if (status === 429) return "يرجى الانتظار قليلًا قبل إرسال رسالة أخرى.";
    if (status === 400 || status === 422) return "تحقق من البيانات المدخلة ثم حاول مرة أخرى.";
    if (status === 403) return "تعذر استخدام خدمة الإرسال من هذا النطاق حاليًا.";
    return "تعذر إرسال الرسالة حاليًا. حاول مرة أخرى.";
  }

  function requireEmailJS() {
    if (!window.emailjs?.send) {
      const error = new Error("EmailJS browser SDK is unavailable.");
      error.status = 503;
      throw error;
    }
    return window.emailjs;
  }

  async function submitContactMessage(payload) {
    const sentAt = formatCurrentTime();
    const email = normalizeText(payload?.email, 254);
    return requireEmailJS().send(SERVICE_ID, CONTACT_TEMPLATE_ID, {
      name: normalizeText(payload?.name, 100),
      email,
      type: contactTypeLabels[payload?.type] || normalizeText(payload?.type, 100),
      subject: normalizeText(payload?.subject, 160),
      message: normalizeText(payload?.message, 5000),
      time: sentAt,
      reply_to: email,
      to_email: SUPPORT_EMAIL,
    });
  }

  async function submitBugReport(payload) {
    const sentAt = formatCurrentTime();
    const email = normalizeText(payload?.email, 254);
    const subject = normalizeText(payload?.subject, 160);
    const description = normalizeText(payload?.description, 5000);
    const technicalDetails = getTechnicalDetails(payload?.sourceUrl, sentAt);
    return requireEmailJS().send(SERVICE_ID, REPORT_TEMPLATE_ID, {
      name: normalizeText(payload?.name, 100),
      email,
      issue_type: issueTypeLabels[payload?.problemType] || normalizeText(payload?.problemType, 100),
      page: pageLabels[payload?.page] || normalizeText(payload?.page, 100),
      message: `عنوان المشكلة: ${subject}\n\nوصف المشكلة:\n${description}`,
      time: sentAt,
      subject,
      description,
      reply_to: email,
      to_email: SUPPORT_EMAIL,
      ...technicalDetails,
    });
  }

  try {
    requireEmailJS().init({
      publicKey: PUBLIC_KEY,
      limitRate: {
        id: "series-tracker-forms",
        throttle: 10000,
      },
    });
  } catch (error) {
    console.error("Could not initialize EmailJS.", error);
  }

  window.SeriesTrackerMessages = Object.freeze({
    getErrorMessage,
    submitBugReport,
    submitContactMessage,
  });

  window.dispatchEvent(new CustomEvent("seriestracker:message-service-ready"));
})();
