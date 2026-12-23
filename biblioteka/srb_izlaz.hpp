// Излаз две функције на DAC. На плочи га остварује srb_izlaz_h533.cpp,
// а у проверама на рачунару testovi/racunar.cpp.
#pragma once
#include <cstdint>

namespace srb {

/// Укључује излаз са задатим бројем узорака у секунди. Може да се позове поново.
void izlaz_pokreni(uint32_t uzoraka_u_sekundi);
void izlaz_zaustavi();
/// Од следећег проласка зрака црта х[0..n-1] и у[0..n-1], укруг. Низови морају да трају.
void izlaz_prikazi(const uint16_t* x, const uint16_t* y, int n);
/// Чека да зрак пређе на последњу предату слику, па је претходна слободна за упис.
void izlaz_sacekaj_zamenu();

}  // namespace srb
