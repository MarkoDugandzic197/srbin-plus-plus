// Покреће преведен Србин++ програм на рачунару; „пиши“ иде на екран.
#include <cstdio>
#include "../../biblioteka/srb_osnova.hpp"
extern "C" void srbin_glavni();
int main() {
    srb::izlaz_teksta = [](const uint8_t* b, int n) { std::fwrite(b, 1, static_cast<size_t>(n), stdout); };
    srbin_glavni();
}
