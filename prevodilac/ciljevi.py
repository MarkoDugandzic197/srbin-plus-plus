"""Паковање преведеног програма за Arduino IDE (STM32duino) и за STM32CubeIDE."""

VRSTE_RUCKI = (('hlpuart', 'UART_HandleTypeDef'), ('huart', 'UART_HandleTypeDef'), ('hi2c', 'I2C_HandleTypeDef'), ('hspi', 'SPI_HandleTypeDef'),
               ('htim', 'TIM_HandleTypeDef'), ('hadc', 'ADC_HandleTypeDef'), ('hdac', 'DAC_HandleTypeDef'), ('hfdcan', 'FDCAN_HandleTypeDef'))

# У CubeMX-у ове ручке прави корисник. На Ардуину их прави преводилац, на ножицама које
# се слажу са Ардуино прикључцима плоче NUCLEO-H533RE. (порт, ножица, AF), редом TX/RX, SCL/SDA, SCK/MISO/MOSI.
UART = {'huart1': ('USART1', (('B', 14, 4), ('B', 15, 4)), 'D1 (TX) и D0 (RX)'),
        'huart2': ('USART2', (('A', 2, 7), ('A', 3, 7)), 'USB кабл (ST-LINK)'),
        'huart3': ('USART3', (('C', 10, 7), ('C', 11, 7)), 'PC10 (TX) и PC11 (RX)'),
        'huart6': ('USART6', (('C', 6, 7), ('C', 7, 7)), 'D9 (TX) и D8 (RX)')}
I2C = {'hi2c1': ('I2C1', (('B', 6, 4), ('B', 7, 4)), 'D15 (SCL) и D14 (SDA)'),
       'hi2c2': ('I2C2', (('B', 10, 4), ('B', 12, 4)), 'D6 (SCL) и PB12 (SDA)')}
SPI = {'hspi1': ('SPI1', (('A', 5, 5), ('A', 6, 5), ('A', 7, 5)), 'D13 (SCK), D12 (MISO) и D11 (MOSI)'),
       'hspi2': ('SPI2', (('B', 13, 5), ('C', 2, 5), ('C', 3, 5)), 'PB13 (SCK), PC2 (MISO) и PC3 (MOSI)')}
# Тајмер → ножице за канале 1 до 4; None ако канал нема ножицу на прикључцима.
TIM = {'htim1': ('TIM1', (('A', 8, 1), ('A', 9, 1), ('A', 10, 1), ('A', 11, 1))),
       'htim2': ('TIM2', (('A', 0, 1), ('B', 3, 1), ('B', 10, 1), None)),
       'htim3': ('TIM3', (('B', 4, 2), ('B', 5, 2), ('B', 0, 2), ('B', 1, 2))),
       'htim4': ('TIM4', (('B', 6, 2), ('B', 7, 2), ('B', 8, 2), ('C', 2, 2))),
       'htim7': ('TIM7', ()),
       'htim8': ('TIM8', (('C', 6, 3), ('C', 7, 3), ('C', 8, 3), ('C', 9, 3))),
       'htim12': ('TIM12', (('B', 14, 2), ('B', 15, 2))),
       'htim15': ('TIM15', (('C', 12, 2),))}
BEZ_NVIC = ('SysTick_Handler', 'HardFault_Handler', 'NMI_Handler', 'MemManage_Handler', 'BusFault_Handler', 'UsageFault_Handler',
            'SVC_Handler', 'PendSV_Handler', 'DebugMon_Handler', 'SecureFault_Handler')


INDEKS = 'https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json'

OSNOVA = ['srb_osnova.hpp', 'srb_osnova.cpp']
PLOCA = OSNOVA + ['srb_ploca.hpp', 'srb_ploca.cpp']
BIBLIOTEKA = {'srb_osnova.hpp': OSNOVA, 'srb_ploca.hpp': PLOCA,
              'srb_osciloskop.hpp': PLOCA + ['srb_osciloskop.hpp', 'srb_osciloskop.cpp', 'srb_slova.cpp', 'srb_izlaz.hpp', 'srb_izlaz_h533.cpp']}


def je_rucka(ime):
    """C++ тип ручке из CubeMX-а, нпр. huart2 → UART_HandleTypeDef, или None."""
    for pocetak, tip in VRSTE_RUCKI:
        if ime.startswith(pocetak) and ime[len(pocetak):].isdigit():
            return tip
    return None


def nozice(lista):
    """Позиви који ножице предају периферији."""
    return ['    nozica(GPIO%s, GPIO_PIN_%d, %d, %s);' % (n[0], n[1], n[2], n[3] if len(n) > 3 else 'GPIO_MODE_AF_PP') for n in lista if n]


def potrebna_biblioteka(rez):
    """Само датотеке библиотеке које програм заиста укључује."""
    tekst = '\n'.join([x['tekst'] for x in rez['datoteke']])
    potrebne = OSNOVA
    for hpp in BIBLIOTEKA:
        if '#include "%s"' % hpp in tekst and len(BIBLIOTEKA[hpp]) > len(potrebne):
            potrebne = BIBLIOTEKA[hpp]
    rez['biblioteka'] = list(potrebne)
    return rez


def ime_rucke_u_programu(p, d):
    svi = set(d.rucke())
    for m in p.redosled:
        if not m.spoljni:
            svi |= set(m.rucke())
    return sorted(svi)


def prekidi_za_hal(rucke, prekidi):
    """HAL_…_Callback зове тек обрада прекида. Њу у CubeIDE прави CubeMX, а за Ардуино мора преводилац: (прекид, позив)."""
    l = []
    for c in prekidi:
        if c.endswith('Handler'):
            continue
        for vrsta, svi in (('TIM', TIM), ('UART', UART), ('I2C', I2C), ('SPI', SPI)):
            if not c.startswith('HAL_' + vrsta):
                continue
            for r in rucke:
                if r not in svi:
                    continue
                u = svi[r][0]
                if vrsta == 'I2C':
                    l += [(u + '_EV', 'HAL_I2C_EV_IRQHandler(&%s)' % r), (u + '_ER', 'HAL_I2C_ER_IRQHandler(&%s)' % r)]
                else:
                    for i in ((u + '_UP', u + '_CC') if u in ('TIM1', 'TIM8') else (u,)):
                        l.append((i, 'HAL_%s_IRQHandler(&%s)' % (vrsta, r)))
        if c.startswith('HAL_GPIO_EXTI'):
            l += [('EXTI%d' % i, 'HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_%d)' % i) for i in range(16)]
    izlaz = []
    for x in l:
        if x not in izlaz and x[0] + '_IRQHandler' not in prekidi:
            izlaz.append(x)
    return izlaz


def rucke_kod(rucke, kanali, prekidi):
    """srb_rucke.cpp: оно што би за исти програм направио CubeMX."""
    hal = prekidi_za_hal(rucke, prekidi)
    prekidi = [i for i in prekidi if i.endswith('_IRQHandler') and i not in BEZ_NVIC] + [i + '_IRQHandler' for i, _ in hal]
    l = ['// Направио преводилац Србин++. Ручке које би у STM32CubeIDE направио CubeMX.',
         '#include "main.h"', '']
    for r in rucke:
        l.append('%s %s;' % (je_rucka(r), r))
    if [r for r in rucke if r != 'htim7']:
        l += ['', 'static void nozica(GPIO_TypeDef* port, uint32_t broj, uint32_t af, uint32_t rezxim) {',
              '    __HAL_RCC_GPIOA_CLK_ENABLE();', '    __HAL_RCC_GPIOB_CLK_ENABLE();', '    __HAL_RCC_GPIOC_CLK_ENABLE();',
              '    GPIO_InitTypeDef g = {};', '    g.Pin = broj;', '    g.Mode = rezxim;',
              '    g.Pull = rezxim == GPIO_MODE_AF_OD ? GPIO_PULLUP : GPIO_NOPULL;', '    g.Speed = GPIO_SPEED_FREQ_HIGH;',
              '    g.Alternate = af;', '    HAL_GPIO_Init(port, &g);', '}']
    if hal:
        l += [''] + ['extern "C" void %s_IRQHandler() { %s; }' % x for x in hal]
    l += ['', 'void srb_rucke_pokreni() {']
    for r in rucke:
        if r in UART:
            u, n, opis = UART[r]
            l += ['    // %s: 115200 бита у секунди, %s' % (u, opis), '    __HAL_RCC_%s_CLK_ENABLE();' % u] + nozice(n) + \
                ['    %s.Instance = %s;' % (r, u), '    %s.Init.BaudRate = 115200;' % r, '    %s.Init.WordLength = UART_WORDLENGTH_8B;' % r,
                 '    %s.Init.StopBits = UART_STOPBITS_1;' % r, '    %s.Init.Parity = UART_PARITY_NONE;' % r, '    %s.Init.Mode = UART_MODE_TX_RX;' % r,
                 '    %s.Init.HwFlowCtl = UART_HWCONTROL_NONE;' % r, '    %s.Init.OverSampling = UART_OVERSAMPLING_16;' % r,
                 '    %s.AdvancedInit.AdvFeatureInit = UART_ADVFEATURE_RXOVERRUNDISABLE_INIT;' % r,
                 '    %s.AdvancedInit.OverrunDisable = UART_ADVFEATURE_OVERRUN_DISABLE;' % r, '    HAL_UART_Init(&%s);' % r]
        elif r in I2C:
            u, n, opis = I2C[r]
            l += ['    // %s: 100 kHz, %s' % (u, opis), '    __HAL_RCC_%s_CLK_ENABLE();' % u] + nozice([x + ('GPIO_MODE_AF_OD',) for x in n]) + \
                ['    %s.Instance = %s;' % (r, u), '    %s.Init.Timing = 0x60808CD3;  // за такт од 250 MHz' % r,
                 '    %s.Init.AddressingMode = I2C_ADDRESSINGMODE_7BIT;' % r, '    HAL_I2C_Init(&%s);' % r]
        elif r in SPI:
            u, n, opis = SPI[r]
            l += ['    // %s: око 1 MHz, режим 0, %s' % (u, opis), '    __HAL_RCC_%s_CLK_ENABLE();' % u] + nozice(n) + \
                ['    %s.Instance = %s;' % (r, u), '    %s.Init.Mode = SPI_MODE_MASTER;' % r, '    %s.Init.Direction = SPI_DIRECTION_2LINES;' % r,
                 '    %s.Init.DataSize = SPI_DATASIZE_8BIT;' % r, '    %s.Init.NSS = SPI_NSS_SOFT;' % r,
                 '    %s.Init.BaudRatePrescaler = SPI_BAUDRATEPRESCALER_128;' % r, '    %s.Init.FirstBit = SPI_FIRSTBIT_MSB;' % r,
                 '    %s.Init.NSSPMode = SPI_NSS_PULSE_DISABLE;' % r, '    %s.Init.NSSPolarity = SPI_NSS_POLARITY_LOW;' % r,
                 '    %s.Init.FifoThreshold = SPI_FIFO_THRESHOLD_01DATA;' % r,
                 '    %s.Init.MasterKeepIOState = SPI_MASTER_KEEP_IO_STATE_ENABLE;' % r, '    HAL_SPI_Init(&%s);' % r]
        else:
            u, n = TIM[r]
            l += ['    // %s: 1000 пута у секунди' % u, '    __HAL_RCC_%s_CLK_ENABLE();' % u,
                  '    %s.Instance = %s;' % (r, u), '    %s.Init.Prescaler = HAL_RCC_GetHCLKFreq() / 1000000 - 1;' % r, '    %s.Init.Period = 999;' % r]
            if n:
                l += ['    HAL_TIM_PWM_Init(&%s);' % r, '    {', '        TIM_OC_InitTypeDef k = {};', '        k.OCMode = TIM_OCMODE_PWM1;']
                for i in range(len(n)):
                    if n[i] and (i + 1 in kanali or not kanali):
                        l += ['    ' + nozice([n[i]])[0], '        HAL_TIM_PWM_ConfigChannel(&%s, &k, TIM_CHANNEL_%d);' % (r, i + 1)]
                l.append('    }')
            else:
                l.append('    HAL_TIM_Base_Init(&%s);' % r)
    for i in prekidi:
        n = i[:-len('Handler')] + 'n'
        l += ['    HAL_NVIC_SetPriority(%s, 5, 0);' % n, '    HAL_NVIC_EnableIRQ(%s);' % n]
    return '\n'.join(l + ['}', ''])


def dodaj_module(p, rez):
    for m in p.redosled:
        if not m.spoljni:
            for ime, redovi in ((m.fajl + '.hpp', m.hpp), (m.fajl + '.cpp', m.cpp)):
                tekst, mapa = m.zavrsi(redovi)
                rez['datoteke'].append({'ime': ime, 'tekst': tekst, 'mapa': mapa, 'vrsta': 'modul', 'modul': m.ime})


def glavna_datoteka(d, rez, nastavak, kraj=()):
    if d.stablo.v == 'modul':
        for ime, redovi in ((d.fajl + '.cpp', d.cpp), (d.fajl + '.hpp', d.hpp)):
            tekst, mapa = d.zavrsi(redovi)
            rez['datoteke'].append({'ime': ime, 'tekst': tekst, 'mapa': mapa, 'vrsta': 'program'})
        rez['glavna'] = d.fajl + '.cpp'
        return
    tekst, mapa = d.zavrsi(d.cpp + [(r, 0) for r in kraj])
    rez['glavna'] = d.fajl + nastavak
    rez['datoteke'].append({'ime': rez['glavna'], 'tekst': tekst, 'mapa': mapa, 'vrsta': 'program'})


def nije_za_arduino(d, rez, od, sta, poruka):
    od = max(od, 0)
    red = d.red(od)
    rez['uredu'] = False
    rez['greske'] = [{'od': od, 'do': od + len(sta), 'red': red + 1, 'kolona': od - d.poceci[red] + 1, 'modul': None, 'poruka': poruka}]
    return rez


def za_arduino(d, p, rez):
    """Фасцикла скице: ime/ime.ino, модули и, ако треба, ручке."""
    rez['fascikla'] = d.fajl if d.stablo.v == 'program' else ''
    if d.stablo.v == 'modul':
        glavna_datoteka(d, rez, '.ino')
        dodaj_module(p, rez)
        return potrebna_biblioteka(rez)
    rucke = ime_rucke_u_programu(p, d)
    nepoznate = [r for r in rucke if r not in UART and r not in I2C and r not in SPI and r not in TIM]
    if nepoznate:
        return nije_za_arduino(d, rez, d.tekst.find(nepoznate[0]), nepoznate[0],
                               'Ручка „%s“ на Ардуину не постоји. Постоје: %s. Изабери STM32CubeIDE ако ти треба баш она.' % (
                                   nepoznate[0], ', '.join(sorted(list(UART) + list(I2C) + list(SPI) + list(TIM)))))
    if 'SysTick_Handler' in d.prekidi:
        od = d.tekst.find('SysTick_Handler')
        return nije_za_arduino(d, rez, od, 'SysTick_Handler', 'SysTick_Handler на Ардуину већ постоји, јер од њега раде милисекунде(). Користи прекид тајмера, на пример TIM7_IRQHandler.')
    treba = bool(rucke or d.prekidi)
    kraj = ['', 'void srb_rucke_pokreni();  // у srb_rucke.cpp'] if treba else []
    kraj += ['', 'void setup() {'] + (['    srb_rucke_pokreni();'] if treba else []) + ['    program::srbin_glavni();', '}', '',
                                                                                  'void loop() {}']
    glavna_datoteka(d, rez, '.ino', kraj)
    dodaj_module(p, rez)
    svi = set(d.cpp_imena)
    for m in p.redosled:
        svi |= m.cpp_imena
    if treba:
        kanali = [k for k in (1, 2, 3, 4) if 'TIM_CHANNEL_%d' % k in svi]
        rez['datoteke'].append({'ime': 'srb_rucke.cpp', 'tekst': rucke_kod(rucke, kanali, d.prekidi), 'mapa': [], 'vrsta': 'podesavanje'})
    if treba or 'main.h' in d.zaglavlja or [m for m in p.redosled if 'main.h' in m.zaglavlja and not m.spoljni]:
        rez['datoteke'].append({'ime': 'main.h', 'vrsta': 'podesavanje', 'mapa': [], 'tekst': '\n'.join(
            ['// Направио преводилац Србин++. Замена за main.h из CubeMX пројекта.', '#pragma once', '#include "stm32h5xx_hal.h"'] +
            ['extern %s %s;' % (je_rucka(r), r) for r in rucke]) + '\n'})
    # Језгро STM32duino има своје обраде прекида и своје HAL_…_MspInit. Где их програм замењује, морају да се искључе.
    opcije = []
    for deo, opcija, uslov in (('TIM', '-DHAL_TIM_MODULE_ONLY', [r for r in rucke if r in TIM]),
                               ('ART', '-DHAL_UART_MODULE_ONLY', [r for r in rucke if r in UART and 'Serial' not in svi]),
                               ('EXTI', '-DHAL_EXTI_MODULE_DISABLED', [])):
        if uslov or [i for i in d.prekidi if deo in i]:
            opcije.append(opcija)
    if opcije:
        rez['datoteke'].append({'ime': 'build_opt.h', 'tekst': '\n'.join(opcije) + '\n', 'mapa': [], 'vrsta': 'podesavanje'})
    rez['datoteke'].append({'ime': 'UPUTSTVO.txt', 'mapa': [], 'vrsta': 'podesavanje', 'tekst': '\n'.join(
        ['Како се %s шаље на плочу из Arduino IDE-а' % rez['naziv'], '',
         '1. File, Preferences, Additional boards manager URLs: додај', '   ' + INDEKS,
         '2. Tools, Board, Boards Manager: инсталирај „STM32 MCU based boards“ (STM32duino), издање 3.1.0 или новије.',
         '3. Отвори %s/%s.' % (rez['fascikla'], rez['glavna']),
         '4. Tools, Board: Nucleo-64. Board part number: Nucleo H533RE. Upload method: Mass Storage.',
         '5. Прикључи плочу USB каблом и притисни Upload.', ''])})
    return potrebna_biblioteka(rez)


def za_kocku(d, p, rez):
    """Датотеке за Core/Src и Core/Inc и упутство шта се дописује у main.c."""
    rez['fascikla'] = d.fajl
    glavna_datoteka(d, rez, '.cpp')
    dodaj_module(p, rez)
    if d.stablo.v == 'modul':
        return potrebna_biblioteka(rez)
    rucke = ime_rucke_u_programu(p, d)
    ukljuci = []
    for r in rucke:
        for pocetak, ime in (('huart', 'USART'), ('hlpuart', 'LPUART'), ('hi2c', 'I2C'), ('hspi', 'SPI'), ('htim', 'TIM'), ('hadc', 'ADC'), ('hdac', 'DAC'), ('hfdcan', 'FDCAN')):
            if r.startswith(pocetak):
                ukljuci.append(ime + r[len(pocetak):])
    l = ['Како се %s ставља у STM32CubeIDE' % rez['naziv'], '',
         '1. Направи пројекат за плочу NUCLEO-H533RE и изабери језик C++.',
         '   (Постојећи C пројекат: десни клик на пројекат, Convert to C++.)',
         '2. У CubeMX-у стави такт на 250 MHz' + (' и укључи: %s.' % ', '.join(ukljuci) if ukljuci else '.')]
    svoji = [i for i in d.prekidi if i.endswith('Handler')]
    if svoji:
        l += ['   Укључи прекиде које програм обрађује (%s), а у NVIC, Code generation,' % ', '.join(svoji),
              '   искључи за њих Generate IRQ handler, јер обраду већ има програм.']
    if len(svoji) < len(d.prekidi):
        l += ['   Програм има и HAL-ове повратне функције (%s).' % ', '.join([i for i in d.prekidi if i not in svoji]),
              '   За њих у NVIC укључи прекид те периферије, а Generate IRQ handler остави укључено.']
    l += ['   Не укључуј DAC1, TIM6, ADC1 ни GPDMA1 канале 4 и 5. Њих подешава библиотека.',
          '3. Све .cpp датотеке одавде стави у Core/Src, а све .hpp у Core/Inc.',
          '4. Properties, C/C++ Build, Settings, MCU G++ Compiler, General: Language standard = GNU++17.',
          '5. У Core/Src/main.c допиши:', '',
          '   /* USER CODE BEGIN PFP */', '   void srbin_glavni(void);', '   /* USER CODE END PFP */', '',
          '   /* USER CODE BEGIN 2 */', '   srbin_glavni();', '   /* USER CODE END 2 */', '',
          '6. Run. Кад мењаш програм, замени само %s.' % rez['glavna'], '']
    rez['datoteke'].append({'ime': 'UPUTSTVO.txt', 'tekst': '\n'.join(l), 'mapa': [], 'vrsta': 'podesavanje'})
    if rucke or d.prekidi:
        # У емулатору нема CubeMX-а, па он ово додаје сам. У пројекат за CubeIDE не иде.
        poznate = [r for r in rucke if r in UART or r in I2C or r in SPI or r in TIM]
        svi = set(d.cpp_imena)
        for m in p.redosled:
            svi |= m.cpp_imena
        rez['cubemx'] = rucke_kod(poznate, [k for k in (1, 2, 3, 4) if 'TIM_CHANNEL_%d' % k in svi], d.prekidi) + \
            ''.join(['%s %s;\n' % (je_rucka(r), r) for r in rucke if r not in poznate])
    return potrebna_biblioteka(rez)
