// Оно што JavaScript позива и чита.
#include "cpu.c"
#include "periferije.c"

VAN(gde_flash) u8* gde_flash(void) { return flash; }
VAN(gde_ram) u8* gde_ram(void) { return ram; }
VAN(gde_registri) u32* gde_registri(void) { return R; }
VAN(gde_fpu) u32* gde_fpu(void) { return S.u; }
VAN(gde_izlaz_t) double* gde_izlaz_t(void) { return izlaz_t; }
VAN(gde_izlaz_v) u32* gde_izlaz_v(void) { return izlaz_v; }
VAN(gde_analogno) u16* gde_analogno(void) { return analogno; }
VAN(gde_adc_citano) u32* gde_adc_citano(void) { return adc_citano; }
VAN(gde_adc_redosled) u32* gde_adc_redosled(void) { return adc_redosled; }
VAN(gde_serijski) u8* gde_serijski(void) { return ser_izlaz; }
VAN(gde_serijski_koji) u8* gde_serijski_koji(void) { return ser_koji; }
VAN(gde_upozorenja) u32* gde_upozorenja(void) { return &upozorenja[0][0]; }
VAN(gde_promene) u32* gde_promene(void) { return &promena_izlaza[0][0]; }

VAN(koliko_izlaza) u32 koliko_izlaza(void) { return izlaz_n; }
VAN(koliko_serijskih) u32 koliko_serijskih(void) { return ser_n; }
VAN(koliko_adc) u32 koliko_adc(void) { return (u32)__builtin_popcount(adc_vidjeno); }
VAN(koliko_upozorenja) u32 koliko_upozorenja(void) { const u32 n = upozorenja_n; upozorenja_n = 0; return n; }
VAN(vreme) double vreme(void) { return vreme_od(cik); }
VAN(takt_mhz) double takt_mhz(void) { return mhz; }
VAN(taktova) double taktova(void) { return (double)cik; }
VAN(pc) u32 pc(void) { return pc_sada; }
VAN(kvar_na) u32 kvar_na(void) { return kvar_pc; }
VAN(kvar_vrsta) int kvar_vrsta(void) { return greska; }
VAN(kvar_adresa) u32 kvar_adresa(void) { return greska_adresa; }
VAN(apsr) u32 apsr(void) { return xpsr(); }
VAN(fpscr_) u32 fpscr_(void) { return fpscr; }
VAN(postavi_pc) void postavi_pc(u32 a) { pc_sada = a & ~1u; }

/** Плоча тек добија напајање: празна меморија, а програм тек треба уписати у флеш. */
VAN(ocisti) void ocisti(void) { memset(flash, 0xFF, FLASHV); }
/** Притисак на RESET. Време тече даље. */
VAN(resetuj) void resetuj(int napajanje) {
    if (napajanje) { memset(ram, 0, RAMV); cik = cik0 = 0; us0 = 0; mhz = 32; upozorenja_n = vec_n = 0; izlaz_n = 0; ser_n = ser_ul_n = ser_ul_p = 0; led_upaljena = 0; memset(promena_izlaza, 0, sizeof promena_izlaza); }
    periferije_reset();
    isprazni_sve();
    cpu_reset();
}
/** Спољни ниво на ножици: 0 маса, 1 3,3 V, 2 није везана. */
VAN(nozica) void nozica(int port, int broj, int nivo) {
    const u16 b = (u16)(1u << broj);
    if (nivo == 2) spolja_vezana[port] &= (u16)~b;
    else { spolja_vezana[port] |= b; if (nivo) spolja_nivo[port] |= b; else spolja_nivo[port] &= (u16)~b; }
    osvezi_ulaz(port);
}
VAN(posalji_serijski) void posalji_serijski(int x) {
    if (ser_ul_n - ser_ul_p >= 4096) return;
    const int prazno = ser_ul_n == ser_ul_p;
    ser_ulaz[ser_ul_n++ & 4095] = (u8)x;
    if (prazno) uart[1].tr = cik + uart_slovo(1);
    uart_stanje(1);
}
/** Удео времена у ком је диода LD2 светлела од прошлог питања. */
VAN(led_us) double led_us(void) {
    osvezi_led();
    const double x = led_upaljena;
    led_upaljena = 0;
    const u32 m = REG(GPIO(0)) >> 10 & 3, af = REG(GPIO(0) + 0x20) >> 20 & 15;
    if (m == 3 && dac_ukljucen(1)) return -(double)dor[1] / 4095.0;
    if (m == 2 && af == 1 && (REG(0x40000000) & 1)) { const u32 p = tim[1].arr + 1, c = REG(0x40000034); return p ? -(double)(c < p ? c : p) / (double)p : 0; }
    return x;
}
VAN(rezim_nozice) int rezim_nozice(int port, int broj) { return (int)(REG(GPIO(port)) >> broj * 2 & 3) | (int)(REG(GPIO(port) + 12) >> broj * 2 & 3) << 2 | (int)(REG(GPIO(port) + 20) >> broj & 1) << 4 | (int)(REG(GPIO(port) + 0x20 + (u32)(broj >> 3) * 4) >> (broj & 7) * 4 & 15) << 5; }
/** Учестаност PWM-а на каналу тајмера, или 0 кад излаз не ради. */
VAN(pwm_hz) double pwm_hz(int i, int k) {
    const u32* d = reg(tim_baza[i]);
    if (!(d[0] & 1) || !(d[8] >> k * 4 & 5) || k >= tim_kanala(i)) return 0;
    const u32 m = d[6 + k / 2] >> ((k & 1) * 8 + 4) & 7, c = d[13 + k], p = tim_periodu(i);
    if (m < 6 || !c || (p && c >= p)) return m == 3 ? mhz * 1e6 / tim[i].po / (p ? p : 4294967296.0) / 2 : 0;
    return mhz * 1e6 / tim[i].po / (p ? p : 4294967296.0);
}
VAN(pwm_udeo) double pwm_udeo(int i, int k) {
    const u32* d = reg(tim_baza[i]);
    const u32 m = d[6 + k / 2] >> ((k & 1) * 8 + 4) & 7, p = tim_periodu(i);
    return m == 3 ? 0.5 : p ? (double)d[13 + k] / p : 0;
}
VAN(citaj32) u32 citaj32(u32 a) { return m_citaj32(a); }
