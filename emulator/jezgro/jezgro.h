// Емулатор STM32H533RE: заједничко за процесор и периферије.
#pragma once
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
typedef unsigned long long u64;
typedef signed char i8;
typedef short i16;
typedef int i32;
typedef long long i64;

#define FLASH0 0x08000000u
#define FLASHV 0x80000u
#define RAM0 0x20000000u
#define RAMV 0x44000u  // SRAM1 + SRAM2 + SRAM3 = 272 KB
#define NIKAD (~0ull)

#define RETKO(x) __builtin_expect(!!(x), 0)
#define CESTO(x) __builtin_expect(!!(x), 1)
#define VAN(ime) __attribute__((export_name(#ime)))

static void* memset(void* d, int c, unsigned long n) {
    u8* p = d;
    while (n--) *p++ = (u8)c;
    return d;
}

// ---- стање процесора ----
static u8 flash[FLASHV] __attribute__((aligned(16)));
static u8 ram[RAMV + 8] __attribute__((aligned(16)));
static u32 R[16];                    // R15 се не користи: место у програму је показивач на операцију
static union { u32 u[32]; float f[32]; } S;
static u32 fpscr;
static u32 sp_drugi;                 // стек који тренутно није у употреби
static u32 control, primask, basepri, faultmask, msplim, psplim, ipsr;
static u32 f_n, f_z, f_c, f_v, f_q, f_ge;  // N и V су бит 31, Z је тачан кад је f_z 0, C је 0 или 1

// ---- време ----
static u64 cik;                      // тактова процесора од укључења
static u64 granica;                  // следећи догађај
static int greska;                   // грешка при приступу меморији: 1 адреса, 2 поравнање, 3 непозната наредба
static u32 greska_adresa;
static u32 prljavo;                  // нешто је промењено од последње провере празне петље
static u32 citano_vreme;             // читан је регистар који се мења сам од себе: 1 не зна се када, 2 тек у тренутку citano_do
static u64 citano_do = ~0ull;
static int spava;
static int trazi_reset;

// периферије
static u32 spor_citaj(u32 a, int v);
static void spor_pisi(u32 a, u32 x, int v);
static void obradi_dogadjaje(void);
static int najbolji_prekid(void);    // број изузетка који сме сада да почне, или 0
static int ima_za_budjenje(void);
static void udji_u_prekid(int broj);
static void izadji_iz_prekida(int broj);
static void odredi_granicu(void);
static u32 vtor(void);
static void postavi_kraj(double us);
static u64 kraj_rada;                // докле процесор сме да ради у овом позиву
