// Србин++: основа. Одговара модулу moduli/систем.txt и уграђеним типовима језика.
// Имена су ћирилична имена пресловљена по табели из jezik/slova.js (ш = sx, ч = cx, …).
#pragma once
#if __cplusplus < 201703L
#error "Библиотека Србин++ тражи C++17: у подешавањима пројекта изабери GNU++17."
#endif
#include <cstdint>
#include <type_traits>

// Arduino.h ове речи прави макроима, а овде су то обична имена функција.
#undef bit
#undef sq
#undef radians
#undef degrees
#undef word
#undef min
#undef max
#undef round
#undef abs

namespace srb {

// ---- ниска: текст до N знакова, места се броје од 1 ----

template <int N>
struct tniska {
    static_assert(N >= 1 && N <= 255, "Ниска има од 1 до 255 знакова");
    uint8_t duzxina = 0;
    char16_t znaci[N] = {};

    constexpr tniska() = default;
    constexpr tniska(char16_t z) { dodaj(z); }
    constexpr tniska(const char16_t* s) { *this += s; }
    template <int M> constexpr tniska(const tniska<M>& s) { *this += s; }

    constexpr void dodaj(char16_t z) { if (duzxina < N) znaci[duzxina++] = z; }
    constexpr char16_t& operator[](int mesto) { return znaci[mesto - 1]; }
    constexpr char16_t operator[](int mesto) const { return znaci[mesto - 1]; }
    char16_t* begin() { return znaci; }
    char16_t* end() { return znaci + duzxina; }
    const char16_t* begin() const { return znaci; }
    const char16_t* end() const { return znaci + duzxina; }
    template <int M> constexpr tniska& operator+=(const tniska<M>& s) {
        for (int i = 0, n = s.duzxina; i < n; i++) dodaj(s.znaci[i]);
        return *this;
    }
    constexpr tniska& operator+=(const char16_t* s) { while (*s) dodaj(*s++); return *this; }
    constexpr tniska& operator+=(char16_t z) { dodaj(z); return *this; }
};
using niska = tniska<255>;

template <int A, int B> niska operator+(const tniska<A>& a, const tniska<B>& b) { niska r(a); r += b; return r; }
template <int A> niska operator+(const tniska<A>& a, const char16_t* b) { return a + niska(b); }
template <int B> niska operator+(const char16_t* a, const tniska<B>& b) { return niska(a) + b; }
template <int A> niska operator+(const tniska<A>& a, char16_t b) { niska r(a); r.dodaj(b); return r; }
template <int B> niska operator+(char16_t a, const tniska<B>& b) { return niska(a) + b; }

/// <0, 0 или >0, као strcmp.
template <int A, int B> int uporedi(const tniska<A>& a, const tniska<B>& b) {
    for (int i = 0; i < a.duzxina && i < b.duzxina; i++)
        if (a.znaci[i] != b.znaci[i]) return a.znaci[i] < b.znaci[i] ? -1 : 1;
    return a.duzxina - b.duzxina;
}
template <int A> int uporedi(const tniska<A>& a, const char16_t* b) { return uporedi(a, niska(b)); }
template <int A> int uporedi(const tniska<A>& a, char16_t b) { return uporedi(a, tniska<1>(b)); }

// Свих шест поређења: ниска са ниском, текстом и знаком, са обе стране.
#define SRB_POREDI(op) \
    template <int A, int B> bool operator op(const tniska<A>& a, const tniska<B>& b) { return uporedi(a, b) op 0; } \
    template <int A> bool operator op(const tniska<A>& a, const char16_t* b) { return uporedi(a, b) op 0; } \
    template <int A> bool operator op(const tniska<A>& a, char16_t b) { return uporedi(a, b) op 0; } \
    template <int B> bool operator op(const char16_t* a, const tniska<B>& b) { return 0 op uporedi(b, a); } \
    template <int B> bool operator op(char16_t a, const tniska<B>& b) { return 0 op uporedi(b, a); }
SRB_POREDI(==)
SRB_POREDI(!=)
SRB_POREDI(<)
SRB_POREDI(>)
SRB_POREDI(<=)
SRB_POREDI(>=)
#undef SRB_POREDI

// ---- низ[DOLE..GORE] од T ----

template <class T, int DOLE, int GORE>
struct niz {
    static_assert(GORE >= DOLE, "Горња граница низа је мања од доње");
    static constexpr int duzxina = GORE - DOLE + 1;
    T e[duzxina];
    constexpr T& operator[](int i) { return e[i - DOLE]; }
    constexpr const T& operator[](int i) const { return e[i - DOLE]; }
    T* begin() { return e; }
    T* end() { return e + duzxina; }
    const T* begin() const { return e; }
    const T* end() const { return e + duzxina; }
};

// Параметар „низ од T“ без граница: прима низ било које дужине, места се броје од 0.
template <class T>
struct otvoren_niz {
    T* e;
    int duzxina;
    otvoren_niz(T* podaci, int n) : e(podaci), duzxina(n) {}
    template <class U> otvoren_niz(const otvoren_niz<U>& a) : e(a.e), duzxina(a.duzxina) {}
    template <class U, int D, int G> otvoren_niz(niz<U, D, G>& a) : e(a.e), duzxina(a.duzxina) {}
    template <class U, int D, int G> otvoren_niz(const niz<U, D, G>& a) : e(a.e), duzxina(a.duzxina) {}
    T& operator[](int i) const { return e[i]; }
    T* begin() const { return e; }
    T* end() const { return e + duzxina; }
};

// ---- скуп од DOLE..GORE ----

template <int DOLE, int GORE>
struct skup {
    static_assert(GORE - DOLE < 256, "Скуп има највише 256 вредности");
    uint32_t r[(GORE - DOLE) / 32 + 1] = {};
    static constexpr bool u_opsegu(int v) { return v >= DOLE && v <= GORE; }
    constexpr skup& ukljuci(int v) { if (u_opsegu(v)) r[(v - DOLE) / 32] |= 1u << ((v - DOLE) % 32); return *this; }
    constexpr skup& iskljuci(int v) { if (u_opsegu(v)) r[(v - DOLE) / 32] &= ~(1u << ((v - DOLE) % 32)); return *this; }
    constexpr skup& ukljuci_opseg(int a, int b) { for (; a <= b; a++) ukljuci(a); return *this; }
    constexpr bool sadrzi(int v) const { return u_opsegu(v) && (r[(v - DOLE) / 32] >> ((v - DOLE) % 32) & 1u); }
    constexpr skup operator+(const skup& b) const { skup c; for (unsigned i = 0; i < sizeof r / 4; i++) c.r[i] = r[i] | b.r[i]; return c; }
    constexpr skup operator-(const skup& b) const { skup c; for (unsigned i = 0; i < sizeof r / 4; i++) c.r[i] = r[i] & ~b.r[i]; return c; }
    constexpr skup operator*(const skup& b) const { skup c; for (unsigned i = 0; i < sizeof r / 4; i++) c.r[i] = r[i] & b.r[i]; return c; }
    constexpr bool operator==(const skup& b) const { for (unsigned i = 0; i < sizeof r / 4; i++) if (r[i] != b.r[i]) return false; return true; }
    constexpr bool operator!=(const skup& b) const { return !(*this == b); }
};

// ---- математика ----

constexpr float pi = 3.14159265f;

float aps(float x);
int32_t caps(int32_t x);
float koren(float x);
inline float kv(float x) { return x * x; }
float stepen(float osnova, float izlozilac);
float sin(float ugao);
float kos(float ugao);
float tang(float ugao);
float arktang2(float y, float x);
float ln(float x);
float eksp(float x);
inline float u_radijane(float stepeni) { return stepeni * (pi / 180.0f); }
inline float u_stepene(float radijani) { return radijani * (180.0f / pi); }
int32_t zaokruzxi(float x);
inline int32_t odseci(float x) { return static_cast<int32_t>(x); }
int32_t pod(float x);
inline int32_t manxi(int32_t a, int32_t b) { return a < b ? a : b; }
inline int32_t vecyi(int32_t a, int32_t b) { return a > b ? a : b; }
inline float rmanxi(float a, float b) { return a < b ? a : b; }
inline float rvecyi(float a, float b) { return a > b ? a : b; }
inline float ogranicxi(float x, float donja, float gornja) { return x < donja ? donja : x > gornja ? gornja : x; }

void posej(uint32_t seme);
int32_t slucxajan(int32_t granica);
float rslucxajan();

// ---- битови ----

inline bool bit(uint32_t vrednost, int32_t mesto) { return (vrednost >> (mesto & 31)) & 1u; }
inline uint32_t sa_bitom(uint32_t vrednost, int32_t mesto) { return vrednost | (1u << (mesto & 31)); }
inline uint32_t bez_bita(uint32_t vrednost, int32_t mesto) { return vrednost & ~(1u << (mesto & 31)); }

// ---- ниске и знакови ----

inline char16_t znak_od(int32_t kod) { return static_cast<char16_t>(kod); }
bool je_slovo(char16_t z);
bool je_cifra(char16_t z);
char16_t veliko(char16_t z);
niska u_nisku(int32_t broj);
niska rniska(float broj, int32_t decimala);
int32_t u_broj(const niska& s);
niska kopiraj(const niska& s, int32_t mesto, int32_t koliko);
int32_t nadxi(const niska& sxta, const niska& s);

// ---- пиши и пиширед ----

/// Куда иду „пиши“ и „пиширед“. Поставља је плоча.постави_испис; док је празна, текст се одбацује.
extern void (*izlaz_teksta)(const uint8_t* bajtovi, int broj);

void pisxi_jedno(char16_t z);
void pisxi_jedno(const char16_t* s);
void pisxi_jedno(const char* s);
void pisxi_jedno(bool v);
void pisxi_jedno(int64_t v);
void pisxi_jedno(uint64_t v);
void pisxi_jedno(float v);
inline void pisxi_jedno(double v) { pisxi_jedno(static_cast<float>(v)); }
// На ARM-у су int и int32_t различити типови, па шаблон хвата све остале целе бројеве.
template <class T, class = std::enable_if_t<std::is_integral_v<T>>>
void pisxi_jedno(T v) {
    if constexpr (std::is_signed_v<T>) pisxi_jedno(static_cast<int64_t>(v));
    else pisxi_jedno(static_cast<uint64_t>(v));
}
template <int N> void pisxi_jedno(const tniska<N>& s) { for (int i = 0; i < s.duzxina; i++) pisxi_jedno(s.znaci[i]); }

template <class... T> void pisxi(const T&... v) { (pisxi_jedno(v), ...); }
template <class... T> void pisxired(const T&... v) { (pisxi_jedno(v), ...); pisxi_jedno(u"\r\n"); }

}  // namespace srb
