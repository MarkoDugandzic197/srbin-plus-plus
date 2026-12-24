/* Оно што у STM32CubeIDE пројекту раде syscalls.c и sysmem.c. */
#include <errno.h>
#include <stddef.h>
#include <stdint.h>
#include <sys/stat.h>

#define SLABO __attribute__((weak))

SLABO int __io_putchar(int z) { return z; }
SLABO int __io_getchar(void) { return -1; }

SLABO int _write(int f, char* p, int n) {
    (void)f;
    for (int i = 0; i < n; i++) __io_putchar(p[i]);
    return n;
}
SLABO int _read(int f, char* p, int n) {
    (void)f;
    for (int i = 0; i < n; i++) p[i] = (char)__io_getchar();
    return n;
}
SLABO int _close(int f) { (void)f; return -1; }
SLABO int _fstat(int f, struct stat* s) { (void)f; s->st_mode = S_IFCHR; return 0; }
SLABO int _isatty(int f) { (void)f; return 1; }
SLABO int _lseek(int f, int p, int d) { (void)f; (void)p; (void)d; return 0; }
SLABO int _open(char* p, int z, ...) { (void)p; (void)z; return -1; }
SLABO int _getpid(void) { return 1; }
SLABO int _kill(int p, int s) { (void)p; (void)s; errno = EINVAL; return -1; }
SLABO void _exit(int s) { (void)s; for (;;) __asm volatile("wfi"); }
SLABO void _init(void) {}
SLABO void _fini(void) {}

SLABO void* _sbrk(ptrdiff_t za) {
    extern uint8_t _end, _estack;
    extern uint32_t _Min_Stack_Size;
    static uint8_t* vrh = 0;
    const uint8_t* granica = (uint8_t*)((uint32_t)&_estack - (uint32_t)&_Min_Stack_Size);
    if (!vrh) vrh = &_end;
    if (vrh + za > granica) { errno = ENOMEM; return (void*)-1; }
    uint8_t* staro = vrh;
    vrh += za;
    return staro;
}
