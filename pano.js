/* Honaz MTAL Dijital Duyuru Panosu — İstemci Motoru (TV & Web Uyumlu) */
(function () {
  "use strict";

  const GUNLER_TR = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const GUNLER_PZT = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  const KISA_GUNLER_PZT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
  const AYLAR_TR = [
    "", "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
  ];

  const LS_VERI_KEY = "honaz_pano_veri_v1";
  const LS_HAVA_KEY = "honaz_pano_hava_v1";

  let veri = null;
  let hava = null;
  let havaCanli = false;
  let simBaslangicGercek = Date.now();
  let programSayfa = 0;
  let sonSayfaDegisim = Date.now();
  let duyuruIndeks = 0;
  let sonDuyuruDegisim = Date.now();
  let sonHavaCekim = 0;
  let sonVeriKontrol = 0;

  // Ticker animasyon durumu
  let tickerX = 0;
  let tickerGenislik = 0;
  let tickerSonMetin = "";
  let tickerSonZaman = performance.now();

  // DOM referansları
  const el = {
    okulLogo: document.getElementById("okul-logo"),
    okulAdi: document.getElementById("okul-adi"),
    bayrakGorsel: document.getElementById("bayrak-gorsel"),
    canliSaat: document.getElementById("canli-saat"),
    canliTarih: document.getElementById("canli-tarih"),
    kontrolSeridi: document.getElementById("kontrol-seridi"),
    btnYenile: document.getElementById("btn-yenile"),
    btnOnizle: document.getElementById("btn-onizle"),
    btnTamekran: document.getElementById("btn-tamekran"),
    havaSehir: document.getElementById("hava-sehir"),
    havaNokta: document.getElementById("hava-durum-nokta"),
    havaAnaIkon: document.getElementById("hava-ana-ikon"),
    havaSicaklik: document.getElementById("hava-sicaklik"),
    havaAciklama: document.getElementById("hava-aciklama"),
    havaDetay: document.getElementById("hava-detay"),
    havaTahmin: document.getElementById("hava-tahmin"),
    zilOnizlemeRozet: document.getElementById("zil-onizleme-rozet"),
    zilBaslik: document.getElementById("zil-baslik"),
    zilSayac: document.getElementById("zil-sayac"),
    zilIlerleme: document.getElementById("zil-ilerleme"),
    programBaslik: document.getElementById("program-baslik"),
    programSayfaBilgi: document.getElementById("program-sayfa-bilgi"),
    programIcerik: document.getElementById("program-icerik"),
    nobetBaslik: document.getElementById("nobet-baslik"),
    nobetIcerik: document.getElementById("nobet-icerik"),
    gunlerIcerik: document.getElementById("gunler-icerik"),
    duyuruNoktalar: document.getElementById("duyuru-noktalar"),
    duyuruIcerik: document.getElementById("duyuru-icerik"),
    tickerRay: document.getElementById("ticker-ray"),
    tickerMetin1: document.getElementById("ticker-metin-1"),
    tickerMetin2: document.getElementById("ticker-metin-2"),
    toast: document.getElementById("bildirim-toast"),
  };

  // =========================================================
  // YARDIMCI FONKSİYONLAR
  // =========================================================

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function trUpper(s) {
    return String(s ?? "").toLocaleUpperCase("tr-TR");
  }

  function toastGoster(mesaj) {
    el.toast.textContent = mesaj;
    el.toast.classList.remove("gizli");
    clearTimeout(toastGoster._t);
    toastGoster._t = setTimeout(() => el.toast.classList.add("gizli"), 2400);
  }

  function saatSaniye(hhmm) {
    const p = String(hhmm || "00:00").trim().split(":").map(Number);
    return (p[0] || 0) * 3600 + (p[1] || 0) * 60 + (p[2] || 0);
  }

  function sureBicimle(toplamSn) {
    const s = Math.max(0, Math.floor(toplamSn));
    const saat = Math.floor(s / 3600);
    const dk = Math.floor((s % 3600) / 60);
    const sn = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return saat > 0 ? `${pad(saat)}:${pad(dk)}:${pad(sn)}` : `${pad(dk)}:${pad(sn)}`;
  }

  function turkceTarih(d) {
    return `${d.getDate()} ${AYLAR_TR[d.getMonth() + 1]} ${d.getFullYear()} ${GUNLER_TR[d.getDay()]}`;
  }

  function jsDayToPztIndex(jsDay) {
    // JS: 0=Paz, 1=Pzt..6=Cmt -> Python weekday: 0=Pzt..6=Paz
    return (jsDay + 6) % 7;
  }

  function wmoAcikla(kod) {
    const k = Number(kod);
    if (k === 0) return ["Açık", "clear"];
    if (k === 1) return ["Az Bulutlu", "partly"];
    if (k === 2) return ["Parçalı Bulutlu", "partly"];
    if (k === 3) return ["Bulutlu", "cloud"];
    if (k === 45 || k === 48) return ["Sisli", "fog"];
    if ([51, 53, 55, 56, 57].includes(k)) return ["Çiseleyen", "rain"];
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(k)) return ["Yağmurlu", "rain"];
    if ([71, 73, 75, 77, 85, 86].includes(k)) return ["Karlı", "snow"];
    if ([95, 96, 99].includes(k)) return ["Fırtınalı", "storm"];
    return ["Bulutlu", "cloud"];
  }

  function havaIkonSvg(tip) {
    switch (tip) {
      case "clear":
        return `<svg viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="14" fill="#FFD94A"/>
          <g stroke="#FFD94A" stroke-width="4" stroke-linecap="round">
            <line x1="32" y1="6" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="58"/>
            <line x1="6" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="58" y2="32"/>
            <line x1="13.6" y1="13.6" x2="17.9" y2="17.9"/><line x1="46.1" y1="46.1" x2="50.4" y2="50.4"/>
            <line x1="50.4" y1="13.6" x2="46.1" y2="17.9"/><line x1="17.9" y1="46.1" x2="13.6" y2="50.4"/>
          </g>
        </svg>`;
      case "partly":
        return `<svg viewBox="0 0 64 64" fill="none">
          <circle cx="24" cy="24" r="11" fill="#FFD94A"/>
          <g stroke="#FFD94A" stroke-width="3" stroke-linecap="round">
            <line x1="24" y1="6" x2="24" y2="10"/><line x1="6" y1="24" x2="10" y2="24"/>
            <line x1="11" y1="11" x2="14" y2="14"/><line x1="37" y1="11" x2="34" y2="14"/>
          </g>
          <path d="M21 48h26a11 11 0 0 0 1-22 14 14 0 0 0-27-3A10 10 0 0 0 21 48Z" fill="#F4F7FF"/>
        </svg>`;
      case "rain":
        return `<svg viewBox="0 0 64 64" fill="none">
          <path d="M18 40h28a10 10 0 0 0 1-20 13 13 0 0 0-25-3 9 9 0 0 0-4 23Z" fill="#E8F0FF"/>
          <g stroke="#7FD3FF" stroke-width="3.5" stroke-linecap="round">
            <line x1="23" y1="46" x2="20" y2="55"/>
            <line x1="33" y1="46" x2="30" y2="55"/>
            <line x1="43" y1="46" x2="40" y2="55"/>
          </g>
        </svg>`;
      case "snow":
        return `<svg viewBox="0 0 64 64" fill="none">
          <path d="M18 40h28a10 10 0 0 0 1-20 13 13 0 0 0-25-3 9 9 0 0 0-4 23Z" fill="#EEF4FF"/>
          <g fill="#FFFFFF">
            <circle cx="23" cy="50" r="3"/><circle cx="33" cy="53" r="3"/><circle cx="43" cy="50" r="3"/>
          </g>
        </svg>`;
      case "storm":
        return `<svg viewBox="0 0 64 64" fill="none">
          <path d="M18 39h28a10 10 0 0 0 1-20 13 13 0 0 0-25-3 9 9 0 0 0-4 23Z" fill="#D5DFF5"/>
          <polygon points="34,39 25,51 32,51 29,60 41,47 34,47" fill="#FFD94A"/>
        </svg>`;
      case "fog":
        return `<svg viewBox="0 0 64 64" fill="none">
          <path d="M18 36h28a9 9 0 0 0 1-18 12 12 0 0 0-23-3 8 8 0 0 0-6 21Z" fill="#E6EEFF"/>
          <g stroke="#D3E2FA" stroke-width="3.5" stroke-linecap="round">
            <line x1="14" y1="44" x2="50" y2="44"/><line x1="18" y1="52" x2="46" y2="52"/>
          </g>
        </svg>`;
      default:
        return `<svg viewBox="0 0 64 64" fill="none">
          <path d="M17 46h30a11 11 0 0 0 1-22 14 14 0 0 0-27-3 10 10 0 0 0-4 25Z" fill="#F2F6FF"/>
        </svg>`;
    }
  }

  // =========================================================
  // VERİ YÜKLEME (Sunucu veri.json -> localStorage -> gömülü)
  // =========================================================

  function yerelOverrideOku() {
    try {
      const ham = localStorage.getItem(LS_VERI_KEY);
      if (ham) return JSON.parse(ham);
    } catch (e) {}
    return null;
  }

  async function veriYukle(ilkMi) {
    let yeniVeri = null;

    // 1) HTTP/HTTPS üzerinden çalışıyorsak önce güncel veri.json'ı dene
    if (location.protocol.startsWith("http")) {
      try {
        const resp = await fetch("veri.json?t=" + Date.now(), { cache: "no-store" });
        if (resp.ok) {
          yeniVeri = await resp.json();
        }
      } catch (e) {}
    }

    // 2) Yönetim panelinden bu tarayıcıda kaydedilmiş yerel düzenleme varsa uygula
    const yerel = yerelOverrideOku();
    if (yerel) {
      yeniVeri = yerel;
    }

    // 3) Hiçbiri yoksa gömülü başlangıç verisini kullan (file:// veya çevrimdışı)
    if (!yeniVeri && window.VERI_BASLANGIC) {
      yeniVeri = JSON.parse(JSON.stringify(window.VERI_BASLANGIC));
    }

    if (yeniVeri) {
      veri = yeniVeri;
      if (ilkMi) {
        hava = veri.konum?.yedek_hava || {};
        try {
          const onb = JSON.parse(localStorage.getItem(LS_HAVA_KEY) || "null");
          if (onb && onb.hava) hava = onb.hava;
        } catch (e) {}
      }
      statikUstGuncelle();
      tickerGuncelle();
    }
  }

  function medyaYolu(yol) {
    if (!yol) return "";
    if (yol.startsWith("data:") || yol.startsWith("http://") || yol.startsWith("https://")) {
      return yol;
    }
    return yol.replace(/\\/g, "/");
  }

  function statikUstGuncelle() {
    if (!veri) return;
    el.okulAdi.textContent = veri.okul?.ad || "Dijital Duyuru Panosu";
    document.title = (veri.okul?.ad || "Dijital Duyuru Panosu") + " — Dijital Pano";
    const logo = medyaYolu(veri.okul?.logo_yolu || "okul evrakları/honaz logo.png");
    if (el.okulLogo.getAttribute("src") !== logo) el.okulLogo.src = logo;
    const bayrak = medyaYolu(veri.okul?.bayrak_yolu || "okul evrakları/bayrak_atatürk.png");
    if (el.bayrakGorsel.getAttribute("src") !== bayrak) el.bayrakGorsel.src = bayrak;
    el.havaSehir.textContent = veri.konum?.ilce || veri.konum?.il || "Honaz/Denizli";
  }

  // =========================================================
  // CANLI HAVA DURUMU (Open-Meteo API, API anahtarsız)
  // =========================================================

  async function havaDurumuCek() {
    if (!veri) return;
    sonHavaCekim = Date.now();
    const konum = veri.konum || {};
    const enlem = typeof konum.ozel_enlem === "number" ? konum.ozel_enlem : 37.7575;
    const boylam = typeof konum.ozel_boylam === "number" ? konum.ozel_boylam : 29.2669;

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${enlem.toFixed(4)}&longitude=${boylam.toFixed(4)}` +
      `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Europe%2FIstanbul&forecast_days=4`;

    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const ham = await resp.json();
      const cur = ham.current;
      const daily = ham.daily;
      const kod = Math.round(Number(cur.weather_code));
      const [aciklama] = wmoAcikla(kod);

      const tahmin = [];
      for (let i = 1; i < Math.min(4, daily.time.length); i++) {
        const d = new Date(daily.time[i] + "T12:00:00");
        tahmin.push({
          gun: KISA_GUNLER_PZT[jsDayToPztIndex(d.getDay())],
          kod: Math.round(Number(daily.weather_code[i])),
          max: Math.round(Number(daily.temperature_2m_max[i])),
          min: Math.round(Number(daily.temperature_2m_min[i])),
        });
      }

      hava = {
        sicaklik: Math.round(Number(cur.temperature_2m)),
        durum: aciklama,
        kod,
        nem: Math.round(Number(cur.relative_humidity_2m)),
        ruzgar: Math.round(Number(cur.wind_speed_10m)),
        tahmin,
      };
      havaCanli = true;
      try {
        localStorage.setItem(LS_HAVA_KEY, JSON.stringify({ zaman: Date.now(), hava }));
      } catch (e) {}
      havaCiz();
    } catch (e) {
      havaCanli = false;
      havaCiz();
    }
  }

  function havaCiz() {
    if (!hava) return;
    el.havaNokta.classList.toggle("canli", havaCanli);
    const kod = Number(hava.kod ?? 3);
    const [varsDurum, ikonTip] = wmoAcikla(kod);
    el.havaAnaIkon.innerHTML = havaIkonSvg(ikonTip);
    el.havaSicaklik.textContent = `${Math.round(Number(hava.sicaklik ?? 0))}°`;
    el.havaAciklama.textContent = hava.durum || varsDurum;
    el.havaDetay.textContent = `Nem %${Math.round(Number(hava.nem ?? 0))} • Rüzgâr ${Math.round(Number(hava.ruzgar ?? 0))} km/s`;

    const tahminler = (hava.tahmin || []).slice(0, 3);
    el.havaTahmin.innerHTML = tahminler
      .map((t) => {
        const [, tTip] = wmoAcikla(t.kod ?? 3);
        return `
          <div class="tahmin-gun">
            <div class="tahmin-ad">${escapeHtml(t.gun || "")}</div>
            <div class="tahmin-ikon">${havaIkonSvg(tTip)}</div>
            <div class="tahmin-derece">${Math.round(t.max ?? 0)}° / ${Math.round(t.min ?? 0)}°</div>
          </div>`;
      })
      .join("");
  }

  // =========================================================
  // ZİL VE DERS DURUMU MOTORU (veri.py ile birebir aynı mantık)
  // =========================================================

  function aktifZaman() {
    const simdi = new Date();
    if (!veri?.gorunum?.simulasyon_modu) return simdi;

    const hedefGun = Number(veri.gorunum.simulasyon_gun || 1); // 1=Pzt..5=Cum
    const hedefSaat = veri.gorunum.simulasyon_saat || "10:25:00";
    const p = hedefSaat.split(":").map(Number);

    const gecenMs = Date.now() - simBaslangicGercek;
    const mevcutPzt = jsDayToPztIndex(simdi.getDay()) + 1; // 1..7
    const gunFark = hedefGun - mevcutPzt;
    const baz = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + gunFark, p[0] || 10, p[1] || 25, p[2] || 0);
    return new Date(baz.getTime() + gecenMs);
  }

  function zilVeDersDurumu(simdi) {
    const egitimTuru = veri.okul?.egitim_turu || "tamgun";
    const gruplar = egitimTuru === "tamgun" ? ["tamgun"] : ["sabah", "ogle"];
    const zilHaritasi = veri.zil_saatleri || {};
    const tamgunMu = egitimTuru === "tamgun";

    const wd = jsDayToPztIndex(simdi.getDay()); // 0=Pzt..6=Paz
    const haftaIci = wd < 5;
    const gunNo = wd + 1;
    const gunAdi = GUNLER_PZT[wd];
    const suAnSn = simdi.getHours() * 3600 + simdi.getMinutes() * 60 + simdi.getSeconds();

    if (haftaIci) {
      const bloklar = [];
      for (const gKod of gruplar) {
        const gBilgi = zilHaritasi[gKod];
        if (!gBilgi) continue;
        for (const ders of gBilgi.dersler || []) {
          const bSn = saatSaniye(ders.baslangic);
          const eSn = saatSaniye(ders.bitis);
          if (eSn <= bSn) continue;
          bloklar.push({
            grup_kod: gKod,
            grup_ad: gBilgi.ad || gKod,
            grup_kisa: gBilgi.kisa_ad || gKod,
            ders_no: Number(ders.no),
            bas_str: ders.baslangic,
            bit_str: ders.bitis,
            bas: bSn,
            bit: eSn,
          });
        }
      }
      bloklar.sort((a, b) => a.bas - b.bas);

      // 1) Aktif ders
      for (const b of bloklar) {
        if (b.bas <= suAnSn && suAnSn < b.bit) {
          const toplam = b.bit - b.bas;
          const gecen = suAnSn - b.bas;
          const kalan = b.bit - suAnSn;
          return {
            durum: "ders",
            aktif_mi: true,
            gun_no: gunNo,
            gun_adi: gunAdi,
            grup_kod: b.grup_kod,
            ders_no: b.ders_no,
            zil_baslik: tamgunMu
              ? `${b.ders_no}. dersin bitmesine`
              : `${b.grup_ad} • ${b.ders_no}. dersin bitmesine`,
            kalan_sn: kalan,
            ilerleme: gecen / Math.max(1, toplam),
            program_baslik: tamgunMu
              ? `Ders Programı – ${gunAdi}, ${b.ders_no}. ders (${b.bas_str} - ${b.bit_str})`
              : `Ders Programı – ${gunAdi}, ${b.grup_ad.toLocaleLowerCase("tr-TR")}, ${b.ders_no}. ders`,
            nobet_baslik: tamgunMu
              ? `Nöbetçi Öğretmenler • ${gunAdi}`
              : `Nöbetçi Öğretmenler • ${b.grup_kisa}`,
          };
        }
      }

      // 2) Teneffüs / Öğle arası
      for (let i = 0; i < bloklar.length - 1; i++) {
        const onceki = bloklar[i];
        const sonraki = bloklar[i + 1];
        if (onceki.bit <= suAnSn && suAnSn < sonraki.bas) {
          const toplam = sonraki.bas - onceki.bit;
          const gecen = suAnSn - onceki.bit;
          const kalan = sonraki.bas - suAnSn;
          const ayniGrup = onceki.grup_kod === sonraki.grup_kod;
          let araMetin, prgB, nobB;
          if (tamgunMu) {
            const araEtiket = toplam >= 25 * 60 ? "Öğle arası" : "Teneffüs";
            araMetin = `${araEtiket} • ${sonraki.ders_no}. derse`;
            prgB = `Ders Programı – ${gunAdi}, ${sonraki.ders_no}. ders (sıradaki)`;
            nobB = `Nöbetçi Öğretmenler • ${gunAdi}`;
          } else {
            araMetin = ayniGrup
              ? `${sonraki.grup_ad} • ${sonraki.ders_no}. derse`
              : `${sonraki.grup_ad} • 1. derse`;
            prgB = `Ders Programı – ${gunAdi}, ${sonraki.grup_ad.toLocaleLowerCase("tr-TR")}, ${sonraki.ders_no}. ders (sıradaki)`;
            nobB = `Nöbetçi Öğretmenler • ${sonraki.grup_kisa}`;
          }
          return {
            durum: "teneffus",
            aktif_mi: true,
            gun_no: gunNo,
            gun_adi: gunAdi,
            grup_kod: sonraki.grup_kod,
            ders_no: sonraki.ders_no,
            zil_baslik: araMetin,
            kalan_sn: kalan,
            ilerleme: gecen / Math.max(1, toplam),
            program_baslik: prgB,
            nobet_baslik: nobB,
          };
        }
      }

      // 3) İlk dersten önce
      if (bloklar.length && suAnSn < bloklar[0].bas) {
        const ilk = bloklar[0];
        return {
          durum: "oncesi",
          aktif_mi: false,
          gun_no: gunNo,
          gun_adi: gunAdi,
          grup_kod: ilk.grup_kod,
          ders_no: ilk.ders_no,
          zil_baslik: tamgunMu
            ? "1. dersin başlamasına"
            : `${ilk.grup_ad} • 1. dersin başlamasına`,
          kalan_sn: ilk.bas - suAnSn,
          ilerleme: 0,
          program_baslik: tamgunMu
            ? `Ders Programı – ${gunAdi}, 1. ders (${ilk.bas_str} - ${ilk.bit_str})`
            : `Ders Programı – ${gunAdi}, ${ilk.grup_ad.toLocaleLowerCase("tr-TR")}, 1. ders`,
          nobet_baslik: tamgunMu
            ? `Nöbetçi Öğretmenler • ${gunAdi}`
            : `Nöbetçi Öğretmenler • ${ilk.grup_kisa}`,
        };
      }
    }

    // 4) Okul saatleri dışı -> sıradaki okul günü
    let gunEkle = 1;
    let sonrakiGun = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + 1);
    while (jsDayToPztIndex(sonrakiGun.getDay()) >= 5) {
      gunEkle++;
      sonrakiGun = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + gunEkle);
    }

    const ilkGrupKod = gruplar[0];
    const ilkGrup = zilHaritasi[ilkGrupKod] || { ad: "Tam gün", kisa_ad: "Günlük", dersler: [] };
    const ilkBas = ilkGrup.dersler?.[0]?.baslangic || "08:30";
    const hedef = new Date(sonrakiGun.getTime() + saatSaniye(ilkBas) * 1000);
    const kalanSn = Math.max(0, Math.floor((hedef.getTime() - simdi.getTime()) / 1000));

    const ornekGrupKod = tamgunMu ? "tamgun" : "ogle";
    const ornekGrup = zilHaritasi[ornekGrupKod] || ilkGrup;
    const sonrakiWd = jsDayToPztIndex(sonrakiGun.getDay());
    const sonrakiGunNo = sonrakiWd + 1;
    const sonrakiGunAdi = GUNLER_PZT[sonrakiWd];

    return {
      durum: "okul_disi",
      aktif_mi: false,
      gun_no: sonrakiGunNo,
      gun_adi: sonrakiGunAdi,
      grup_kod: ornekGrupKod,
      ders_no: 1,
      zil_baslik: `${sonrakiGunAdi} • 1. dersin başlamasına`,
      kalan_sn: kalanSn,
      ilerleme: 0,
      program_baslik: veri.gorunum?.okul_disi_ornek_goster !== false
        ? `Ders Programı – ${sonrakiGunAdi}, 1. ders (sıradaki okul günü)`
        : "Ders Programı – Okul saatleri dışı",
      nobet_baslik: tamgunMu
        ? `Nöbetçi Öğretmenler • ${sonrakiGunAdi}`
        : `Nöbetçi Öğretmenler • ${ornekGrup.kisa_ad || "Öğle"}`,
    };
  }

  function dersListesiGetir(grupKod, gunNo, dersNo) {
    const dp = veri.ders_programi || {};
    const kayitlar = dp.kayitlar || {};
    const anahtar = `${grupKod}_${gunNo}_${dersNo}`;
    if (Object.prototype.hasOwnProperty.call(kayitlar, anahtar)) {
      return kayitlar[anahtar] || [];
    }
    return dp.varsayilan || [];
  }

  function nobetListesiGetir(grupKod, gunNo) {
    const nb = veri.nobetciler || {};
    const kayitlar = nb.kayitlar || {};
    const anahtar = `${grupKod}_${gunNo}`;
    if (kayitlar[anahtar] && kayitlar[anahtar].length) {
      return kayitlar[anahtar];
    }
    return nb.varsayilan || [];
  }

  function yaklasanOnemliGunler(simdi, adet) {
    const bugun = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate());
    const sonuclar = [];
    for (const oge of veri.onemli_gunler || []) {
      const ay = Number(oge.ay);
      const gun = Number(oge.gun);
      const ad = String(oge.ad || "").trim();
      if (!ay || !gun || !ad) continue;

      let hedef = new Date(bugun.getFullYear(), ay - 1, gun);
      if (hedef.getMonth() !== ay - 1 || hedef.getDate() !== gun) continue;
      if (hedef < bugun) {
        hedef = new Date(bugun.getFullYear() + 1, ay - 1, gun);
      }
      const kalan = Math.round((hedef - bugun) / 86400000);
      sonuclar.push({
        tarih_str: `${gun} ${AYLAR_TR[ay] || ay}`,
        ad,
        kalan_gun: kalan,
        bugun_mu: kalan === 0,
      });
    }
    sonuclar.sort((a, b) => a.kalan_gun - b.kalan_gun || a.ad.localeCompare(b.ad, "tr"));
    return sonuclar.slice(0, adet);
  }

  // =========================================================
  // EKRAN ÇİZİMİ
  // =========================================================

  function tumunuCiz() {
    if (!veri) return;
    const simdi = aktifZaman();
    const durum = zilVeDersDurumu(simdi);

    // 1) Saat & Tarih
    const pad = (n) => String(n).padStart(2, "0");
    el.canliSaat.textContent = `${pad(simdi.getHours())}:${pad(simdi.getMinutes())}`;
    el.canliTarih.textContent = turkceTarih(simdi);

    // 2) Zil Kartı
    const simAktif = Boolean(veri.gorunum?.simulasyon_modu);
    el.zilOnizlemeRozet.classList.toggle("gizli", !simAktif);
    el.btnOnizle.classList.toggle("btn-aktif", simAktif);
    el.btnOnizle.textContent = simAktif ? "Canlı Saat" : "Önizle";

    el.zilBaslik.textContent = durum.zil_baslik;
    const sayacStr = sureBicimle(durum.kalan_sn);
    el.zilSayac.textContent = sayacStr;
    el.zilSayac.classList.toggle("uzun", sayacStr.length > 5);
    el.zilIlerleme.style.width = `${Math.max(0, Math.min(100, durum.ilerleme * 100)).toFixed(1)}%`;

    // 3) Ders Programı
    dersProgramiCiz(durum);

    // 4) Nöbetçi Öğretmenler
    nobetCiz(durum);

    // 5) Önemli Günler
    onemliGunlerCiz(simdi);

    // 6) Duyurular
    duyurularCiz();
  }

  function dersProgramiCiz(durum) {
    const dp = veri.ders_programi || {};
    if (dp.gorunum_modu === "gorsel" && dp.gorsel_yolu) {
      el.programBaslik.textContent = "Ders Programı";
      el.programSayfaBilgi.classList.add("gizli");
      const src = medyaYolu(dp.gorsel_yolu);
      const mevcutImg = el.programIcerik.querySelector("img");
      if (!mevcutImg || mevcutImg.getAttribute("src") !== src) {
        el.programIcerik.innerHTML = `<img class="kart-gorsel-tam" src="${escapeHtml(src)}" alt="Ders Programı" />`;
      }
      return;
    }

    el.programBaslik.textContent = durum.program_baslik;

    if (!durum.aktif_mi && durum.durum === "okul_disi" && veri.gorunum?.okul_disi_ornek_goster === false) {
      el.programSayfaBilgi.classList.add("gizli");
      el.programIcerik.innerHTML = `<div class="bos-mesaj">Şu anda aktif ders bulunmuyor.</div>`;
      return;
    }

    const satirlar = dersListesiGetir(durum.grup_kod, durum.gun_no, durum.ders_no);
    if (!satirlar.length) {
      el.programSayfaBilgi.classList.add("gizli");
      el.programIcerik.innerHTML = `<div class="bos-mesaj">Bu ders saatinde planlı ders bulunmuyor.</div>`;
      return;
    }

    const sayfaBasi = 32;
    const toplamSayfa = Math.max(1, Math.ceil(satirlar.length / sayfaBasi));
    const sayfaSuresiMs = Math.max(5, Number(veri.gorunum?.program_sayfa_suresi || 15)) * 1000;
    if (toplamSayfa > 1 && Date.now() - sonSayfaDegisim >= sayfaSuresiMs) {
      programSayfa = (programSayfa + 1) % toplamSayfa;
      sonSayfaDegisim = Date.now();
    }
    programSayfa %= toplamSayfa;

    if (toplamSayfa > 1) {
      el.programSayfaBilgi.textContent = `${programSayfa + 1} / ${toplamSayfa}`;
      el.programSayfaBilgi.classList.remove("gizli");
    } else {
      el.programSayfaBilgi.classList.add("gizli");
    }

    const dilim = satirlar.slice(programSayfa * sayfaBasi, (programSayfa + 1) * sayfaBasi);
    const tekSutun = dilim.length <= 16;

    const sutunHtml = (liste) =>
      `<div class="program-sutun">` +
      liste
        .map(
          (k) => `
          <div class="program-satir">
            <span class="prg-sinif">${escapeHtml(k.sinif || "")}</span>
            <span class="prg-ders">${escapeHtml(trUpper(k.ders || ""))}</span>
            <span class="prg-ogretmen">${escapeHtml(trUpper(k.ogretmen || ""))}</span>
          </div>`
        )
        .join("") +
      `</div>`;

    let html = "";
    if (tekSutun) {
      html = `<div class="program-izgara tek-sutun">${sutunHtml(dilim)}</div>`;
    } else {
      const yarim = Math.ceil(dilim.length / 2);
      html = `<div class="program-izgara iki-sutun">${sutunHtml(dilim.slice(0, yarim))}${sutunHtml(dilim.slice(yarim))}</div>`;
    }

    if (el.programIcerik.dataset.sonHtml !== html) {
      el.programIcerik.dataset.sonHtml = html;
      el.programIcerik.innerHTML = html;
    }
  }

  function nobetCiz(durum) {
    const nb = veri.nobetciler || {};
    if (nb.gorunum_modu === "gorsel" && nb.gorsel_yolu) {
      el.nobetBaslik.textContent = "Nöbetçi Öğretmenler";
      const src = medyaYolu(nb.gorsel_yolu);
      const mevcutImg = el.nobetIcerik.querySelector("img");
      if (!mevcutImg || mevcutImg.getAttribute("src") !== src) {
        el.nobetIcerik.innerHTML = `<img class="kart-gorsel-tam" src="${escapeHtml(src)}" alt="Nöbetçi Öğretmenler" />`;
      }
      return;
    }

    el.nobetBaslik.textContent = durum.nobet_baslik;
    const liste = nobetListesiGetir(durum.grup_kod, durum.gun_no);
    if (!liste.length) {
      el.nobetIcerik.innerHTML = `<div class="bos-mesaj">Nöbetçi öğretmen kaydı yok.</div>`;
      return;
    }

    const html =
      `<div class="nobet-liste">` +
      liste
        .map(
          (k) => `
          <div class="nobet-satir">
            <span class="nobet-yer">${escapeHtml(trUpper(k.yer || ""))}</span>
            <span class="nobet-ogretmen">${escapeHtml(trUpper(k.ogretmen || ""))}</span>
          </div>`
        )
        .join("") +
      `</div>`;

    if (el.nobetIcerik.dataset.sonHtml !== html) {
      el.nobetIcerik.dataset.sonHtml = html;
      el.nobetIcerik.innerHTML = html;
    }
  }

  function onemliGunlerCiz(simdi) {
    const gunler = yaklasanOnemliGunler(simdi, 3);
    if (!gunler.length) {
      el.gunlerIcerik.innerHTML = `<div class="bos-mesaj">Kayıtlı önemli gün bulunmuyor.</div>`;
      return;
    }

    const html =
      `<div class="gunler-liste">` +
      gunler
        .map((g) => {
          const sag = g.bugun_mu
            ? `<span class="bugun-rozet">BUGÜN</span>`
            : `<span class="gun-kalan">${g.kalan_gun === 1 ? "Yarın" : g.kalan_gun + " gün"}</span>`;
          return `
            <div class="gun-satir">
              <span class="gun-tarih">${escapeHtml(g.tarih_str)}</span>
              <span class="gun-ad">${escapeHtml(g.ad)}</span>
              ${sag}
            </div>`;
        })
        .join("") +
      `</div>`;

    if (el.gunlerIcerik.dataset.sonHtml !== html) {
      el.gunlerIcerik.dataset.sonHtml = html;
      el.gunlerIcerik.innerHTML = html;
    }
  }

  function duyurularCiz() {
    const aktifler = (veri.duyurular || []).filter((d) => d.aktif !== false);
    if (!aktifler.length) {
      el.duyuruNoktalar.innerHTML = "";
      el.duyuruIcerik.innerHTML = `<div class="bos-mesaj">Duyuru bulunmuyor.</div>`;
      return;
    }

    const gecisMs = Math.max(4, Number(veri.gorunum?.duyuru_gecis_suresi || 10)) * 1000;
    if (aktifler.length > 1 && Date.now() - sonDuyuruDegisim >= gecisMs) {
      duyuruIndeks = (duyuruIndeks + 1) % aktifler.length;
      sonDuyuruDegisim = Date.now();
    }
    duyuruIndeks %= aktifler.length;

    if (aktifler.length > 1) {
      el.duyuruNoktalar.innerHTML = aktifler
        .map((_, idx) => `<span class="duyuru-nokta ${idx === duyuruIndeks ? "aktif" : ""}"></span>`)
        .join("");
    } else {
      el.duyuruNoktalar.innerHTML = "";
    }

    const d = aktifler[duyuruIndeks];
    const etiket = trUpper(String(d.etiket || "").trim());
    const onemli = etiket.includes("ÖNEMLİ") || etiket.includes("ACİL");
    const html = `
      ${etiket ? `<span class="duyuru-etiket ${onemli ? "onemli" : ""}">${escapeHtml(etiket)}</span>` : ""}
      ${d.baslik ? `<div class="duyuru-baslik">${escapeHtml(d.baslik)}</div>` : ""}
      ${d.metin ? `<div class="duyuru-metin">${escapeHtml(d.metin)}</div>` : ""}
    `;

    if (el.duyuruIcerik.dataset.sonHtml !== html) {
      el.duyuruIcerik.dataset.sonHtml = html;
      el.duyuruIcerik.innerHTML = html;
    }
  }

  // =========================================================
  // ALTTAN KAYAN SÖZLER (60 FPS KESİNTİSİZ)
  // =========================================================

  function tickerGuncelle() {
    if (!veri) return;
    const sozler = (veri.guzel_sozler || []).map((s) => String(s).trim()).filter(Boolean);
    const liste = sozler.length ? sozler : ["Hayatta en hakiki mürşit ilimdir. — Mustafa Kemal Atatürk"];
    const ayirici = "     •     ";
    const tamMetin = liste.join(ayirici) + ayirici;
    if (tamMetin === tickerSonMetin) return;
    tickerSonMetin = tamMetin;
    el.tickerMetin1.textContent = tamMetin;
    el.tickerMetin2.textContent = tamMetin;
    requestAnimationFrame(() => {
      tickerGenislik = el.tickerMetin1.offsetWidth || 1000;
    });
  }

  function tickerDongusu(simdi) {
    const dtSn = Math.min(0.1, (simdi - tickerSonZaman) / 1000);
    tickerSonZaman = simdi;
    if (tickerGenislik > 0) {
      const hiz = Math.max(0.6, Math.min(6.0, Number(veri?.gorunum?.kayan_yazi_hizi || 2.0)));
      // 30 FPS'te hiz px -> saniyede ~30 * hiz px
      tickerX -= hiz * 32 * dtSn;
      if (-tickerX >= tickerGenislik) {
        tickerX += tickerGenislik;
      }
      el.tickerRay.style.transform = `translate3d(${tickerX.toFixed(1)}px, 0, 0)`;
    }
    requestAnimationFrame(tickerDongusu);
  }

  // =========================================================
  // KONTROLLER, KISAYOLLAR VE WAKE LOCK
  // =========================================================

  function tamEkranDegistir() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  document.addEventListener("fullscreenchange", () => {
    el.btnTamekran.textContent = document.fullscreenElement ? "Pencere" : "Tam Ekran";
  });

  function simulasyonDegistir() {
    if (!veri) return;
    veri.gorunum = veri.gorunum || {};
    veri.gorunum.simulasyon_modu = !veri.gorunum.simulasyon_modu;
    simBaslangicGercek = Date.now();
    tumunuCiz();
    toastGoster(veri.gorunum.simulasyon_modu ? "Önizleme (ders saati) modu açıldı" : "Canlı saat moduna geçildi");
  }

  async function panoyuYenile() {
    await veriYukle(false);
    await havaDurumuCek();
    tumunuCiz();
    toastGoster("Pano yenilendi");
  }

  el.btnYenile.addEventListener("click", panoyuYenile);
  el.btnOnizle.addEventListener("click", simulasyonDegistir);
  el.btnTamekran.addEventListener("click", tamEkranDegistir);

  document.addEventListener("keydown", (e) => {
    if (e.key === "F5" || e.key === "r" || e.key === "R") {
      e.preventDefault();
      panoyuYenile();
    } else if (e.key === "s" || e.key === "S") {
      simulasyonDegistir();
    } else if (e.key === "F11") {
      e.preventDefault();
      tamEkranDegistir();
    } else if (e.key === "F2" || e.key === "a" || e.key === "A") {
      location.href = "yonetim.html";
    }
  });

  // URL ?kiosk=1 ise kontrol çubuğunu fare üzerine gelene kadar gizle
  if (new URLSearchParams(location.search).get("kiosk") === "1") {
    el.kontrolSeridi.classList.add("kiosk-gizli");
  }

  // Android TV / Tarayıcı ekran uyku engelleyici (destekleniyorsa)
  async function wakeLockAktifEt() {
    try {
      if ("wakeLock" in navigator) {
        await navigator.wakeLock.request("screen");
      }
    } catch (e) {}
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") wakeLockAktifEt();
  });

  // =========================================================
  // BAŞLATMA DÖNGÜSÜ
  // =========================================================

  async function baslat() {
    await veriYukle(true);
    havaCiz();
    tumunuCiz();
    havaDurumuCek();
    wakeLockAktifEt();
    requestAnimationFrame(tickerDongusu);

    setInterval(() => {
      tumunuCiz();
      const simdi = Date.now();
      const havaYenileMs = Math.max(5, Number(veri?.gorunum?.hava_yenileme_dk || 15)) * 60000;
      if (simdi - sonHavaCekim >= havaYenileMs) {
        havaDurumuCek();
      }
      // İnternette / yerel sunucuda barındırılıyorsa 60 sn'de bir veri.json güncellemesini kontrol et
      if (location.protocol.startsWith("http") && simdi - sonVeriKontrol >= 60000) {
        sonVeriKontrol = simdi;
        veriYukle(false);
      }
    }, 1000);
  }

  window.addEventListener("resize", () => {
    tickerGenislik = el.tickerMetin1.offsetWidth || tickerGenislik;
  });

  baslat();
})();
