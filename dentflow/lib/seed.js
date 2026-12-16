"use strict";

const { hashPassword, randomId } = require("./crypto");
const { todayIso, addDays } = require("./util");

function defaultHours() {
  const hours = {};
  for (let d = 0; d < 7; d++) {
    hours[d] = { on: d === 0 ? 0 : 1, s: 540, e: d === 6 ? 1020 : 1140 };
  }
  return hours;
}

function seedPlatform() {
  const today = todayIso();
  const ownerPass = hashPassword("demo1234");
  const staffPass = hashPassword("hekim123");

  const clinics = [
    {
      id: "c_dentaprime",
      slug: "dentaprime",
      name: "DentaPrime Ağız ve Diş Sağlığı",
      status: "active",
      createdAt: addDays(today, -180) + "T09:00:00.000Z",
      settings: {
        clinicType: "poliklinik",
        hours: defaultHours(),
        brk: { on: 1, s: 750, e: 810 },
        step: 10,
        maxDays: 30,
        lead: 60,
        autoConfirm: 1,
        unitsCount: 3,
        onlineBookingEnabled: 1,
        currency: "TRY"
      },
      branding: {
        accent: "#0284c7",
        tagline: "İmplantoloji, Estetik Diş Hekimliği ve Ortodonti Merkezi",
        description: "Nişantaşı kliniğimizde dijital gülüş tasarımı, 3D tomografi ve uzman hekim kadromuzla hizmet veriyoruz.",
        address: "Valikonağı Cad. No: 42/4, Nişantaşı, İstanbul",
        phone: "5324108820",
        email: "info@dentaprime.demo",
        loginTitle: "DentaPrime Klinik Sistemi",
        loginSubtitle: "Hekim ve asistan çalışma alanı. Hasta kartları, odontogram ve koltuk planı.",
        showPrices: 1
      }
    },
    {
      id: "c_aestheticsmile",
      slug: "aesthetic-smile",
      name: "Aura Ortodonti & Estetik Diş",
      status: "active",
      createdAt: addDays(today, -120) + "T10:00:00.000Z",
      settings: {
        hours: defaultHours(),
        brk: { on: 1, s: 780, e: 840 },
        step: 30,
        maxDays: 30,
        lead: 60,
        autoConfirm: 1,
        unitsCount: 2,
        onlineBookingEnabled: 1,
        currency: "TRY"
      },
      branding: {
        accent: "#0d9488",
        tagline: "Şeffaf Plak, Lamina ve Gülüş Tasarımı Kliniği",
        description: "Dijital ölçü ve kişiye özel estetik diş hekimliği çözümleri.",
        address: "Bağdat Cad. No: 188, Kadıköy, İstanbul",
        phone: "5339204411",
        email: "merhaba@aurasmile.demo",
        loginTitle: "Aura Ortodonti Paneli",
        loginSubtitle: "Klinik operasyon, tedavi ve hasta takip ekranı.",
        showPrices: 1
      }
    }
  ];

  // Staff for DentaPrime
  const staff = [
    {
      id: "st_kerem", clinicId: "c_dentaprime", name: "Dt. Kerem Yılmaz",
      title: "Başhekim · İmplantoloji & Cerrahi", specialty: "İmplantoloji", role: "dentist",
      unit: 1, phone: "5321112233", color: "#0284c7", active: 1, hours: defaultHours(),
      createdAt: addDays(today, -180) + "T09:00:00.000Z"
    },
    {
      id: "st_zeynep", clinicId: "c_dentaprime", name: "Uzm. Dt. Zeynep Kaya",
      title: "Ortodonti Uzmanı", specialty: "Ortodonti", role: "dentist",
      unit: 2, phone: "5322223344", color: "#0d9488", active: 1, hours: defaultHours(),
      createdAt: addDays(today, -170) + "T09:00:00.000Z"
    },
    {
      id: "st_emre", clinicId: "c_dentaprime", name: "Dt. Emre Demir",
      title: "Endodonti & Restoratif Diş Hekimi", specialty: "Endodonti", role: "dentist",
      unit: 3, phone: "5323334455", color: "#4f46e5", active: 1, hours: defaultHours(),
      createdAt: addDays(today, -150) + "T09:00:00.000Z"
    },
    {
      id: "st_eda", clinicId: "c_dentaprime", name: "Eda Şahin",
      title: "Klinik Asistanı & Hasta Koordinatörü", specialty: "Asistan", role: "assistant",
      unit: 0, phone: "5324445566", color: "#64748b", active: 1, hours: defaultHours(),
      createdAt: addDays(today, -150) + "T09:00:00.000Z"
    },
    // Staff for Aura Ortodonti
    {
      id: "st_selin", clinicId: "c_aestheticsmile", name: "Uzm. Dt. Selin Arslan",
      title: "Kurucu · Ortodonti & Estetik", specialty: "Ortodonti", role: "dentist",
      unit: 1, phone: "5335556677", color: "#0d9488", active: 1, hours: defaultHours(),
      createdAt: addDays(today, -120) + "T10:00:00.000Z"
    },
    {
      id: "st_mert", clinicId: "c_aestheticsmile", name: "Dt. Mert Öztürk",
      title: "Estetik & Protez Uzmanı", specialty: "Protez", role: "dentist",
      unit: 2, phone: "5336667788", color: "#0284c7", active: 1, hours: defaultHours(),
      createdAt: addDays(today, -110) + "T10:00:00.000Z"
    }
  ];

  const users = [
    { id: "u_kerem", clinicId: "c_dentaprime", username: "dt.kerem", password: ownerPass, role: "owner", staffId: "st_kerem", name: "Dt. Kerem Yılmaz", mustChangePassword: false, createdAt: addDays(today, -180) + "T09:00:00.000Z" },
    { id: "u_zeynep", clinicId: "c_dentaprime", username: "dt.zeynep", password: staffPass, role: "dentist", staffId: "st_zeynep", name: "Uzm. Dt. Zeynep Kaya", mustChangePassword: false, createdAt: addDays(today, -170) + "T09:00:00.000Z" },
    { id: "u_emre", clinicId: "c_dentaprime", username: "dt.emre", password: staffPass, role: "dentist", staffId: "st_emre", name: "Dt. Emre Demir", mustChangePassword: false, createdAt: addDays(today, -150) + "T09:00:00.000Z" },
    { id: "u_eda", clinicId: "c_dentaprime", username: "asistan.eda", password: staffPass, role: "assistant", staffId: "st_eda", name: "Eda Şahin", mustChangePassword: false, createdAt: addDays(today, -150) + "T09:00:00.000Z" },
    { id: "u_selin", clinicId: "c_aestheticsmile", username: "dt.selin", password: ownerPass, role: "owner", staffId: "st_selin", name: "Uzm. Dt. Selin Arslan", mustChangePassword: false, createdAt: addDays(today, -120) + "T10:00:00.000Z" },
    { id: "u_mert", clinicId: "c_aestheticsmile", username: "dt.mert", password: staffPass, role: "dentist", staffId: "st_mert", name: "Dt. Mert Öztürk", mustChangePassword: false, createdAt: addDays(today, -110) + "T10:00:00.000Z" }
  ];

  const procedures = [
    // DentaPrime procedures
    { id: "pr_1", clinicId: "c_dentaprime", name: "İlk Muayene & Panoramik Röntgen", category: "Muayene", duration: 30, price: 1200, onlineVisible: 1, description: "Detaylı ağız içi muayene, dijital röntgen ve tedavi planlaması.", active: 1, sort: 1 },
    { id: "pr_2", clinicId: "c_dentaprime", name: "Diş Taşı Temizliği (Detertraj)", category: "Periodontoloji", duration: 30, price: 2400, onlineVisible: 1, description: "Ultrasonik temizlik ve polisaj işlemi.", active: 1, sort: 2 },
    { id: "pr_3", clinicId: "c_dentaprime", name: "Kompozit Estetik Dolgu", category: "Konservatif", duration: 45, price: 3200, onlineVisible: 1, description: "Tek diş çürük temizliği ve estetik kompozit restorasyon.", active: 1, sort: 3 },
    { id: "pr_4", clinicId: "c_dentaprime", name: "Kanal Tedavisi (Endodonti)", category: "Endodonti", duration: 60, price: 6500, onlineVisible: 1, description: "Döner alet sistemi ile tek/çok köklü kanal tedavisi.", active: 1, sort: 4 },
    { id: "pr_5", clinicId: "c_dentaprime", name: "Zirkonyum Kuron Kaplama", category: "Protez", duration: 45, price: 11500, onlineVisible: 0, description: "Dijital ölçü ile yüksek dayanımlı zirkonyum kuron.", active: 1, sort: 5 },
    { id: "pr_6", clinicId: "c_dentaprime", name: "Titanyum Dental İmplant", category: "İmplantoloji", duration: 60, price: 24000, onlineVisible: 0, description: "Avrupa menşeli titanyum implant cerrahisi (üst yapı hariç).", active: 1, sort: 6 },
    { id: "pr_7", clinicId: "c_dentaprime", name: "20 Yaş Dişi Cerrahi Çekim", category: "Cerrahi", duration: 45, price: 5500, onlineVisible: 1, description: "Gömülü veya yarı gömülü 20'lik diş çekimi.", active: 1, sort: 7 },
    { id: "pr_8", clinicId: "c_dentaprime", name: "Şeffaf Plak (Ortodonti Kontrol)", category: "Ortodonti", duration: 30, price: 3500, onlineVisible: 1, description: "Şeffaf plak ölçümü ve aylık ortodontik kontrol.", active: 1, sort: 8 },
    // Aura procedures
    { id: "pr_a1", clinicId: "c_aestheticsmile", name: "Ortodonti & Gülüş Analizi", category: "Muayene", duration: 30, price: 1500, onlineVisible: 1, description: "3D ağız içi tarama ve gülüş tasarımı ön değerlendirmesi.", active: 1, sort: 1 },
    { id: "pr_a2", clinicId: "c_aestheticsmile", name: "Porselen Lamina (Veneer)", category: "Protez", duration: 60, price: 16500, onlineVisible: 0, description: "Minimum aşındırma ile estetik E-max yaprak porselen.", active: 1, sort: 2 },
    { id: "pr_a3", clinicId: "c_aestheticsmile", name: "Ofis Tipi Diş Beyazlatma", category: "Konservatif", duration: 45, price: 7500, onlineVisible: 1, description: "LED aktivasyonlu tek seans profesyonel beyazlatma.", active: 1, sort: 3 }
  ];

  // Rich patients for DentaPrime with realistic FDI Odontograms
  const patients = [
    {
      id: "pt_1",
      clinicId: "c_dentaprime",
      name: "Ayşe Demirci",
      phone: "5327894512",
      birthYear: 1988,
      bloodType: "A Rh+",
      allergies: ["Penisilin"],
      systemicConditions: [],
      notes: "Sağ üst azı dişinde sıcak-soğuk hassasiyeti ile başvurdu. Penisilin grubu antibiyotik reçete edilmeyecek.",
      odontogram: {
        "16": { status: "root_canal", note: "Kanal tedavisi devam ediyor" },
        "15": { status: "caries", note: "Mezyal çürük" },
        "26": { status: "filling", note: "Kompozit dolgu (2024)" },
        "36": { status: "crown", note: "Zirkonyum kuron" },
        "48": { status: "missing", note: "Çekilmiş" }
      },
      clinicalNotes: [
        { id: "cn_1", date: addDays(today, -14), author: "Dt. Emre Demir", text: "16 nolu dişe ekstirpasyon ve kök kanal şekillendirmesi yapıldı. Geçici dolgu konuldu." },
        { id: "cn_2", date: addDays(today, -3), author: "Dt. Emre Demir", text: "15 nolu dişte mezyal arayüz çürüğü tespit edildi, dolgu planlandı." }
      ],
      visitCount: 4,
      createdAt: addDays(today, -90) + "T10:00:00.000Z",
      lastVisit: addDays(today, -3)
    },
    {
      id: "pt_2",
      clinicId: "c_dentaprime",
      name: "Murat Karahan",
      phone: "5356128890",
      birthYear: 1974,
      bloodType: "0 Rh+",
      allergies: [],
      systemicConditions: ["Hipertansiyon", "Kan Sulandırıcı"],
      notes: "Kardiyoloji konsültasyonu mevcut. Cerrahi öncesi tansiyon ölçümü yapılmalı.",
      odontogram: {
        "36": { status: "implant", note: "Titanyum implant yerleştirildi, osteointegrasyon bekleniyor" },
        "37": { status: "missing", note: "Eski çekim" },
        "14": { status: "crown", note: "Zirkonyum" },
        "24": { status: "filling", note: "MOD kompozit" },
        "46": { status: "root_canal", note: "2023 kanal" }
      },
      clinicalNotes: [
        { id: "cn_3", date: addDays(today, -21), author: "Dt. Kerem Yılmaz", text: "36 bölgesine 4.1x10mm implant primer stabilite 35 Ncm ile yerleştirildi. Sütür atıldı." }
      ],
      visitCount: 5,
      createdAt: addDays(today, -110) + "T11:30:00.000Z",
      lastVisit: addDays(today, -21)
    },
    {
      id: "pt_3",
      clinicId: "c_dentaprime",
      name: "Selin Aksoy",
      phone: "5423319904",
      birthYear: 1996,
      bloodType: "B Rh+",
      allergies: ["Lateks"],
      systemicConditions: [],
      notes: "Şeffaf plak ortodonti hastası. Nitril eldiven kullanılmalı.",
      odontogram: {
        "18": { status: "missing", note: "Gömülü çekildi" },
        "28": { status: "missing", note: "Gömülü çekildi" },
        "21": { status: "filling", note: "İnsizal estetik dolgu" }
      },
      clinicalNotes: [
        { id: "cn_4", date: addDays(today, -28), author: "Uzm. Dt. Zeynep Kaya", text: "Plak 8-9-10 teslim edildi. Alt ön bölgede IPR 0.2mm uygulandı." }
      ],
      visitCount: 7,
      createdAt: addDays(today, -150) + "T14:00:00.000Z",
      lastVisit: addDays(today, -28)
    },
    {
      id: "pt_4",
      clinicId: "c_dentaprime",
      name: "Caner Yıldız",
      phone: "5384457712",
      birthYear: 1991,
      bloodType: "AB Rh+",
      allergies: [],
      systemicConditions: [],
      notes: "Düzenli yıllık kontrol hastası.",
      odontogram: {
        "11": { status: "crown", note: "Zirkonyum prova aşamasında" },
        "21": { status: "crown", note: "Zirkonyum prova aşamasında" },
        "47": { status: "caries", note: "Oklüzal başlangıç çürüğü" }
      },
      clinicalNotes: [
        { id: "cn_5", date: addDays(today, -7), author: "Dt. Kerem Yılmaz", text: "11-21 prepare edildi, dijital ölçü alınıp Nova Dental Lab'a iletildi. Renk: A1." }
      ],
      visitCount: 3,
      createdAt: addDays(today, -60) + "T16:00:00.000Z",
      lastVisit: addDays(today, -7)
    },
    {
      id: "pt_5",
      clinicId: "c_dentaprime",
      name: "Zehra Koç",
      phone: "5369012234",
      birthYear: 1982,
      bloodType: "0 Rh-",
      allergies: [],
      systemicConditions: ["Tip 2 Diyabet"],
      notes: "HbA1c 6.8 — sabah randevuları tercih ediliyor.",
      odontogram: {
        "25": { status: "caries", note: "Derin dentin çürüğü" },
        "35": { status: "filling", note: "Amalgam -> Kompozit değişimi" }
      },
      clinicalNotes: [],
      visitCount: 2,
      createdAt: addDays(today, -35) + "T09:30:00.000Z",
      lastVisit: addDays(today, -10)
    },
    {
      id: "pt_a1",
      clinicId: "c_aestheticsmile",
      name: "Defne Korkmaz",
      phone: "5338881122",
      birthYear: 1994,
      bloodType: "A Rh+",
      allergies: [],
      systemicConditions: [],
      notes: "Üst 6 ön diş lamina planlaması.",
      odontogram: {
        "13": { status: "crown", note: "E-max lamina" },
        "12": { status: "crown", note: "E-max lamina" },
        "11": { status: "crown", note: "E-max lamina" },
        "21": { status: "crown", note: "E-max lamina" }
      },
      clinicalNotes: [],
      visitCount: 3,
      createdAt: addDays(today, -45) + "T11:00:00.000Z",
      lastVisit: addDays(today, -5)
    }
  ];

  const treatments = [
    { id: "tr_1", clinicId: "c_dentaprime", patientId: "pt_1", tooth: "16", procedureId: "pr_4", procedureName: "Kanal Tedavisi (Endodonti)", dentistId: "st_emre", status: "in_progress", price: 6500, note: "2. seans kanal dolumu yapılacak", plannedDate: addDays(today, -14), completedDate: null, createdAt: addDays(today, -14) + "T10:00:00.000Z" },
    { id: "tr_2", clinicId: "c_dentaprime", patientId: "pt_1", tooth: "15", procedureId: "pr_3", procedureName: "Kompozit Estetik Dolgu", dentistId: "st_emre", status: "planned", price: 3200, note: "Kanal sonrası aynı seansta", plannedDate: today, completedDate: null, createdAt: addDays(today, -3) + "T11:00:00.000Z" },
    { id: "tr_3", clinicId: "c_dentaprime", patientId: "pt_2", tooth: "36", procedureId: "pr_6", procedureName: "Titanyum Dental İmplant", dentistId: "st_kerem", status: "completed", price: 24000, note: "Cerrahi tamamlandı", plannedDate: addDays(today, -21), completedDate: addDays(today, -21), createdAt: addDays(today, -25) + "T09:00:00.000Z" },
    { id: "tr_4", clinicId: "c_dentaprime", patientId: "pt_2", tooth: "36", procedureId: "pr_5", procedureName: "Zirkonyum Kuron Kaplama", dentistId: "st_kerem", status: "planned", price: 11500, note: "İmplant üstü protez (8 hafta sonra)", plannedDate: addDays(today, 35), completedDate: null, createdAt: addDays(today, -21) + "T10:00:00.000Z" },
    { id: "tr_5", clinicId: "c_dentaprime", patientId: "pt_4", tooth: "11", procedureId: "pr_5", procedureName: "Zirkonyum Kuron Kaplama", dentistId: "st_kerem", status: "in_progress", price: 11500, note: "Prova bekleniyor", plannedDate: addDays(today, -7), completedDate: null, createdAt: addDays(today, -7) + "T15:00:00.000Z" },
    { id: "tr_6", clinicId: "c_dentaprime", patientId: "pt_4", tooth: "21", procedureId: "pr_5", procedureName: "Zirkonyum Kuron Kaplama", dentistId: "st_kerem", status: "in_progress", price: 11500, note: "Prova bekleniyor", plannedDate: addDays(today, -7), completedDate: null, createdAt: addDays(today, -7) + "T15:00:00.000Z" },
    { id: "tr_7", clinicId: "c_dentaprime", patientId: "pt_5", tooth: "25", procedureId: "pr_3", procedureName: "Kompozit Estetik Dolgu", dentistId: "st_emre", status: "planned", price: 3200, note: "Sabah randevusu", plannedDate: today, completedDate: null, createdAt: addDays(today, -10) + "T09:00:00.000Z" }
  ];

  const payments = [
    { id: "pay_1", clinicId: "c_dentaprime", patientId: "pt_1", amount: 4000, method: "Kredi Kartı", note: "Kanal tedavisi ön ödeme", date: addDays(today, -14), recordedBy: "Eda Şahin", createdAt: addDays(today, -14) + "T11:00:00.000Z" },
    { id: "pay_2", clinicId: "c_dentaprime", patientId: "pt_2", amount: 24000, method: "Havale/EFT", note: "36 İmplant cerrahisi", date: addDays(today, -21), recordedBy: "Dt. Kerem Yılmaz", createdAt: addDays(today, -21) + "T12:00:00.000Z" },
    { id: "pay_3", clinicId: "c_dentaprime", patientId: "pt_4", amount: 10000, method: "Kredi Kartı", note: "11-21 Zirkonyum peşinat", date: addDays(today, -7), recordedBy: "Eda Şahin", createdAt: addDays(today, -7) + "T16:30:00.000Z" }
  ];

  const labOrders = [
    { id: "lab_1", clinicId: "c_dentaprime", patientId: "pt_4", dentistId: "st_kerem", tooth: "11, 21", workType: "Zirkonyum Kuron (2 Üye)", labName: "Nova Dental Lab", shade: "A1", status: "ready", sentDate: addDays(today, -7), dueDate: today, cost: 4200, note: "Klinikte prova için teslim alındı", createdAt: addDays(today, -7) + "T16:00:00.000Z" },
    { id: "lab_2", clinicId: "c_dentaprime", patientId: "pt_3", dentistId: "st_zeynep", tooth: "Üst/Alt", workType: "Retainer Gece Plağı", labName: "OrthoTech Lab", shade: "Şeffaf", status: "sent", sentDate: addDays(today, -2), dueDate: addDays(today, 3), cost: 1600, note: "Dijital STL gönderildi", createdAt: addDays(today, -2) + "T14:00:00.000Z" },
    { id: "lab_3", clinicId: "c_dentaprime", patientId: "pt_2", dentistId: "st_kerem", tooth: "36", workType: "İmplant Üstü Ti-Base Zirkonyum", labName: "Nova Dental Lab", shade: "A2", status: "trial", sentDate: addDays(today, -5), dueDate: addDays(today, 1), cost: 3800, note: "Abutment uyum provası yapılacak", createdAt: addDays(today, -5) + "T11:00:00.000Z" }
  ];

  // Appointments: Today's live clinic schedule + past 5 months for analytics + upcoming
  const appointments = [
    // Today (Unit 1, Unit 2, Unit 3)
    {
      id: "ap_t1", clinicId: "c_dentaprime", code: "482910",
      patientId: "pt_4", patientName: "Caner Yıldız", patientPhone: "5384457712",
      staffId: "st_kerem", unit: 1, procedureIds: ["pr_5"], procedureNames: ["Zirkonyum Kuron Prova"],
      date: today, startMin: 570, duration: 45, price: 0, status: "in_chair", source: "clinic",
      complaint: "11-21 Zirkonyum prova seansı", createdAt: addDays(today, -7) + "T16:00:00.000Z"
    },
    {
      id: "ap_t2", clinicId: "c_dentaprime", code: "591023",
      patientId: "pt_1", patientName: "Ayşe Demirci", patientPhone: "5327894512",
      staffId: "st_emre", unit: 3, procedureIds: ["pr_4", "pr_3"], procedureNames: ["Kanal Tedavisi (Endodonti)", "Kompozit Estetik Dolgu"],
      date: today, startMin: 600, duration: 60, price: 9700, status: "arrived", source: "clinic",
      complaint: "16 kanal dolumu + 15 dolgu", createdAt: addDays(today, -3) + "T12:00:00.000Z"
    },
    {
      id: "ap_t3", clinicId: "c_dentaprime", code: "673114",
      patientId: "pt_3", patientName: "Selin Aksoy", patientPhone: "5423319904",
      staffId: "st_zeynep", unit: 2, procedureIds: ["pr_8"], procedureNames: ["Şeffaf Plak (Ortodonti Kontrol)"],
      date: today, startMin: 660, duration: 30, price: 3500, status: "confirmed", source: "clinic",
      complaint: "11. plak kontrolü", createdAt: addDays(today, -5) + "T10:00:00.000Z"
    },
    {
      id: "ap_t4", clinicId: "c_dentaprime", code: "782341",
      patientId: "pt_5", patientName: "Zehra Koç", patientPhone: "5369012234",
      staffId: "st_emre", unit: 3, procedureIds: ["pr_3"], procedureNames: ["Kompozit Estetik Dolgu"],
      date: today, startMin: 840, duration: 45, price: 3200, status: "confirmed", source: "online_portal",
      complaint: "Sol üst dişimde sızlama var", createdAt: addDays(today, -1) + "T18:20:00.000Z"
    },
    {
      id: "ap_t5", clinicId: "c_dentaprime", code: "894512",
      patientId: "pt_2", patientName: "Murat Karahan", patientPhone: "5356128890",
      staffId: "st_kerem", unit: 1, procedureIds: ["pr_1"], procedureNames: ["İmplant Kontrol & Röntgen"],
      date: today, startMin: 900, duration: 30, price: 0, status: "confirmed", source: "clinic",
      complaint: "36 implant kontrolü", createdAt: addDays(today, -4) + "T14:00:00.000Z"
    },
    // Tomorrow
    {
      id: "ap_tm1", clinicId: "c_dentaprime", code: "912345",
      patientId: "pt_1", patientName: "Ayşe Demirci", patientPhone: "5327894512",
      staffId: "st_zeynep", unit: 2, procedureIds: ["pr_2"], procedureNames: ["Diş Taşı Temizliği (Detertraj)"],
      date: addDays(today, 1), startMin: 600, duration: 30, price: 2400, status: "confirmed", source: "clinic",
      complaint: "6 aylık rutin temizlik", createdAt: today + "T08:00:00.000Z"
    }
  ];

  // Add historical completed appointments for 6-month chart
  const histProcs = [
    { id: "pr_1", name: "İlk Muayene & Panoramik Röntgen", price: 1200, dur: 30 },
    { id: "pr_2", name: "Diş Taşı Temizliği (Detertraj)", price: 2400, dur: 30 },
    { id: "pr_3", name: "Kompozit Estetik Dolgu", price: 3200, dur: 45 },
    { id: "pr_4", name: "Kanal Tedavisi (Endodonti)", price: 6500, dur: 60 },
    { id: "pr_6", name: "Titanyum Dental İmplant", price: 24000, dur: 60 }
  ];
  const staffIds = ["st_kerem", "st_zeynep", "st_emre"];
  const ptIds = ["pt_1", "pt_2", "pt_3", "pt_4", "pt_5"];
  const ptNames = ["Ayşe Demirci", "Murat Karahan", "Selin Aksoy", "Caner Yıldız", "Zehra Koç"];
  const ptPhones = ["5327894512", "5356128890", "5423319904", "5384457712", "5369012234"];

  for (let m = 5; m >= 0; m--) {
    const count = 8 + (5 - m) * 2;
    for (let i = 0; i < count; i++) {
      const dayOffset = -(m * 30 + (i * 3) + 2);
      const dt = addDays(today, dayOffset);
      const pr = histProcs[(m + i) % histProcs.length];
      const pi = (i + m) % ptIds.length;
      const si = (i + m) % staffIds.length;
      appointments.push({
        id: randomId("ap_h_"),
        clinicId: "c_dentaprime",
        code: String(100000 + m * 1000 + i),
        patientId: ptIds[pi],
        patientName: ptNames[pi],
        patientPhone: ptPhones[pi],
        staffId: staffIds[si],
        unit: si + 1,
        procedureIds: [pr.id],
        procedureNames: [pr.name],
        date: dt,
        startMin: 540 + (i % 6) * 60,
        duration: pr.dur,
        price: pr.price,
        status: "completed",
        source: i % 5 === 0 ? "online_portal" : "clinic",
        complaint: "",
        createdAt: dt + "T09:00:00.000Z"
      });
    }
  }

  const waitlist = [
    { id: "wl_1", clinicId: "c_dentaprime", patientId: "pt_5", patientName: "Zehra Koç", patientPhone: "5369012234", staffId: "st_emre", procedureName: "Kompozit Estetik Dolgu", preferredNote: "Sabah saatleri (09:00-11:30), iptal olursa gelebilir", createdAt: addDays(today, -1) + "T10:00:00.000Z" },
    { id: "wl_2", clinicId: "c_dentaprime", patientId: "pt_4", patientName: "Caner Yıldız", patientPhone: "5384457712", staffId: "st_kerem", procedureName: "Zirkonyum Kuron Prova", preferredNote: "Öğleden sonra erken slot", createdAt: today + "T08:15:00.000Z" }
  ];

  const blocks = [
    { id: "blk_1", clinicId: "c_dentaprime", date: today, startMin: 690, duration: 30, unit: 1, staffId: "st_kerem", type: "acil", title: "Acil / Yeni Hasta Bloğu", createdAt: today + "T08:00:00.000Z" }
  ];

  const utsRecords = [
    { id: "uts_1", clinicId: "c_dentaprime", patientId: "pt_2", dentistId: "st_kerem", tooth: "36", brand: "Straumann BLX 4.1x10mm", udi: "(01)07640123456789(17)281231(10)LOT9942A", date: addDays(today, -21), note: "ÜTS tekil bildirim yapıldı" }
  ];

  return {
    version: 1,
    clinics,
    users,
    staff,
    procedures,
    patients,
    treatments,
    payments,
    labOrders,
    appointments,
    waitlist,
    blocks,
    utsRecords
  };
}

module.exports = { seedPlatform };
