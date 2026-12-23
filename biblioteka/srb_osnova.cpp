#include "srb_osnova.hpp"

#include <cmath>

namespace srb {

float aps(float x) { return std::fabs(x); }
int32_t caps(int32_t x) { return x < 0 ? -x : x; }
float koren(float x) { return x <= 0 ? 0.0f : std::sqrt(x); }
float stepen(float osnova, float izlozilac) { return std::pow(osnova, izlozilac); }
float sin(float ugao) { return std::sin(ugao); }
float kos(float ugao) { return std::cos(ugao); }
float tang(float ugao) { return std::tan(ugao); }
float arktang2(float y, float x) { return std::atan2(y, x); }
float ln(float x) { return std::log(x); }
float eksp(float x) { return std::exp(x); }
int32_t zaokruzxi(float x) { return static_cast<int32_t>(x < 0 ? x - 0.5f : x + 0.5f); }
int32_t pod(float x) { return static_cast<int32_t>(std::floor(x)); }

// Генератор xorshift32.
static uint32_t slucaj = 2463534242u;
static uint32_t sledeci_slucaj() {
    slucaj ^= slucaj << 13;
    slucaj ^= slucaj >> 17;
    slucaj ^= slucaj << 5;
    return slucaj;
}
void posej(uint32_t seme) { slucaj = seme ? seme : 2463534242u; }
int32_t slucxajan(int32_t granica) {
    if (granica <= 0) return 0;
    return static_cast<int32_t>((static_cast<uint64_t>(sledeci_slucaj()) * static_cast<uint32_t>(granica)) >> 32);
}
float rslucxajan() { return static_cast<float>(sledeci_slucaj() >> 8) * (1.0f / 16777216.0f); }

bool je_cifra(char16_t z) { return z >= u'0' && z <= u'9'; }
bool je_slovo(char16_t z) {
    return (z >= u'a' && z <= u'z') || (z >= u'A' && z <= u'Z') || (z >= 0x00C0 && z <= 0x017F) || (z >= 0x0400 && z <= 0x045F);
}
char16_t veliko(char16_t z) {
    if ((z >= u'a' && z <= u'z') || (z >= 0x0430 && z <= 0x044F)) return z - 0x20;
    if (z >= 0x0450 && z <= 0x045F) return z - 0x50;  // ђ, ј, љ, њ, ћ, џ
    if (z == u'č' || z == u'ć' || z == u'đ' || z == u'š' || z == u'ž') return z - 1;
    return z;
}

static niska iz_cifara(uint64_t v, bool negativan, int najmanje = 1) {
    char16_t c[24];
    int n = 0;
    do { c[n++] = static_cast<char16_t>(u'0' + v % 10); v /= 10; } while (v || n < najmanje);
    niska r;
    if (negativan) r.dodaj(u'-');
    while (n) r.dodaj(c[--n]);
    return r;
}
niska u_nisku(int32_t broj) {
    return iz_cifara(broj < 0 ? 0ull - static_cast<int64_t>(broj) : broj, broj < 0);
}
niska rniska(float broj, int32_t decimala) {
    if (std::isnan(broj)) return niska(u"није број");
    if (std::isinf(broj) || std::fabs(broj) > 9e15f) return niska(broj < 0 ? u"-много" : u"много");
    if (decimala < 0) decimala = 0;
    if (decimala > 6) decimala = 6;
    uint32_t m = 1;
    for (int i = 0; i < decimala; i++) m *= 10;
    const double a = std::fabs(static_cast<double>(broj));
    uint64_t celo = static_cast<uint64_t>(a);
    uint32_t deo = static_cast<uint32_t>((a - static_cast<double>(celo)) * m + 0.5);
    if (deo >= m) { celo++; deo -= m; }
    niska r = iz_cifara(celo, broj < 0 && (celo || deo));
    if (decimala) { r.dodaj(u'.'); r += iz_cifara(deo, false, decimala); }
    return r;
}
int32_t u_broj(const niska& s) {
    int i = 0;
    while (i < s.duzxina && s.znaci[i] == u' ') i++;
    const bool neg = i < s.duzxina && s.znaci[i] == u'-';
    if (neg) i++;
    if (i == s.duzxina) return 0;
    int64_t v = 0;
    for (; i < s.duzxina; i++) {
        if (!je_cifra(s.znaci[i])) return 0;
        v = v * 10 + (s.znaci[i] - u'0');
        if (v > 2147483648LL) return 0;
    }
    if (!neg && v > 2147483647LL) return 0;
    return static_cast<int32_t>(neg ? -v : v);
}
niska kopiraj(const niska& s, int32_t mesto, int32_t koliko) {
    niska r;
    if (mesto < 1) mesto = 1;
    for (int32_t i = mesto - 1; i < s.duzxina && koliko > 0; i++, koliko--) r.dodaj(s.znaci[i]);
    return r;
}
int32_t nadxi(const niska& sxta, const niska& s) {
    if (sxta.duzxina == 0) return 0;
    for (int i = 0; i + sxta.duzxina <= s.duzxina; i++) {
        int j = 0;
        while (j < sxta.duzxina && s.znaci[i + j] == sxta.znaci[j]) j++;
        if (j == sxta.duzxina) return i + 1;
    }
    return 0;
}

void (*izlaz_teksta)(const uint8_t*, int) = nullptr;

void pisxi_jedno(char16_t z) {
    if (!izlaz_teksta) return;
    uint8_t b[3];
    int n = 0;
    if (z < 0x80) b[n++] = static_cast<uint8_t>(z);
    else if (z < 0x800) { b[n++] = 0xC0 | (z >> 6); b[n++] = 0x80 | (z & 0x3F); }
    else { b[n++] = 0xE0 | (z >> 12); b[n++] = 0x80 | ((z >> 6) & 0x3F); b[n++] = 0x80 | (z & 0x3F); }
    izlaz_teksta(b, n);
}
void pisxi_jedno(const char16_t* s) { while (*s) pisxi_jedno(*s++); }
void pisxi_jedno(const char* s) {
    int n = 0;
    while (s[n]) n++;
    if (izlaz_teksta && n) izlaz_teksta(reinterpret_cast<const uint8_t*>(s), n);
}
void pisxi_jedno(bool v) { pisxi_jedno(v ? u"тачно" : u"нетачно"); }
void pisxi_jedno(int64_t v) { pisxi_jedno(iz_cifara(v < 0 ? 0ull - static_cast<uint64_t>(v) : v, v < 0)); }
void pisxi_jedno(uint64_t v) { pisxi_jedno(iz_cifara(v, false)); }
void pisxi_jedno(float v) { pisxi_jedno(rniska(v, 3)); }

}  // namespace srb
