// У STM32CubeIDE пројекту CubeMX сам прави stm32h5xx_it.c, stm32h5xx_hal_msp.c и делове main.c.
// Корисник у картицу обично стави само main.c, па се овде дописује оно што недостаје.
// Шта недостаје види се по именима у преведеним датотекама.

// Тајмер → ножице канала (порт, број, AF), на прикључцима плоче.
const TIM_NOZICE = {
  1: [['A', 8, 1], ['A', 9, 1], ['A', 10, 1], ['A', 11, 1]], 2: [['A', 0, 1], ['B', 3, 1], ['B', 10, 1], ['A', 3, 1]], 3: [['B', 4, 2], ['B', 5, 2], ['B', 0, 2], ['B', 1, 2]],
  4: [['B', 6, 2], ['B', 7, 2], ['B', 8, 2], ['C', 2, 2]], 8: [['C', 6, 3], ['C', 7, 3], ['C', 8, 3], ['C', 9, 3]], 12: [['B', 14, 2], ['B', 15, 2]], 15: [['C', 12, 2]],
};
const UART_NOZICE = { USART1: [['B', 14, 4], ['B', 15, 4]], USART2: [['A', 2, 7], ['A', 3, 7]], USART3: [['C', 10, 7], ['C', 11, 7]], USART6: [['C', 6, 7], ['C', 7, 7]] };
const I2C_NOZICE = { I2C1: [['B', 6, 4], ['B', 7, 4]], I2C2: [['B', 10, 4], ['B', 12, 4]] };
const SPI_NOZICE = { SPI1: [['A', 5, 5], ['A', 6, 5], ['A', 7, 5]], SPI2: [['B', 13, 5], ['C', 2, 5], ['C', 3, 5]] };
const TIM_PREKIDI = { 1: ['TIM1_BRK', 'TIM1_UP', 'TIM1_TRG_COM', 'TIM1_CC'], 8: ['TIM8_BRK', 'TIM8_UP', 'TIM8_TRG_COM', 'TIM8_CC'] };
const timPrekidi = (n) => TIM_PREKIDI[n] ?? [`TIM${n}`];

const TAKT = `void SystemClock_Config(void) {
    RCC_OscInitTypeDef o = {0};
    RCC_ClkInitTypeDef c = {0};
    __HAL_PWR_VOLTAGESCALING_CONFIG(PWR_REGULATOR_VOLTAGE_SCALE0);
    while (!__HAL_PWR_GET_FLAG(PWR_FLAG_VOSRDY)) {}
    o.OscillatorType = RCC_OSCILLATORTYPE_HSE;
    o.HSEState = RCC_HSE_ON;
    o.PLL.PLLState = RCC_PLL_ON;
    o.PLL.PLLSource = RCC_PLL1_SOURCE_HSE;
    o.PLL.PLLM = 12;
    o.PLL.PLLN = 250;
    o.PLL.PLLP = 2;
    o.PLL.PLLQ = 2;
    o.PLL.PLLR = 2;
    o.PLL.PLLRGE = RCC_PLL1_VCIRANGE_1;
    o.PLL.PLLVCOSEL = RCC_PLL1_VCORANGE_WIDE;
    if (HAL_RCC_OscConfig(&o) != HAL_OK) Error_Handler();
    c.ClockType = RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_SYSCLK | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2 | RCC_CLOCKTYPE_PCLK3;
    c.SYSCLKSource = RCC_SYSCLKSOURCE_PLLCLK;
    c.AHBCLKDivider = RCC_SYSCLK_DIV1;
    c.APB1CLKDivider = RCC_HCLK_DIV1;
    c.APB2CLKDivider = RCC_HCLK_DIV1;
    c.APB3CLKDivider = RCC_HCLK_DIV1;
    if (HAL_RCC_ClockConfig(&c, FLASH_LATENCY_5) != HAL_OK) Error_Handler();
    __HAL_FLASH_SET_PROGRAM_DELAY(FLASH_PROGRAMMING_DELAY_2);
}`;

/** Кружни пренос преко GPDMA какав CubeMX прави у stm32h5xx_hal_msp.c. */
const dma = ({ rucka, zahtev, polje, uPeriferiju, bita }) => {
  const k = rucka.slice('handle_'.length), s = `DMA_SRC_DATAWIDTH_${{ 8: 'BYTE', 16: 'HALFWORD', 32: 'WORD' }[bita]}`, d = s.replace('SRC', 'DEST');
  return `    {
        static DMA_NodeTypeDef cvor; static DMA_QListTypeDef lista;
        DMA_NodeConfTypeDef c = {0};
        __HAL_RCC_${k.split('_')[0]}_CLK_ENABLE();
        c.NodeType = DMA_GPDMA_LINEAR_NODE;
        c.Init.Request = ${zahtev};
        c.Init.BlkHWRequest = DMA_BREQ_SINGLE_BURST;
        c.Init.Direction = ${uPeriferiju ? 'DMA_MEMORY_TO_PERIPH' : 'DMA_PERIPH_TO_MEMORY'};
        c.Init.SrcInc = ${uPeriferiju ? 'DMA_SINC_INCREMENTED' : 'DMA_SINC_FIXED'};
        c.Init.DestInc = ${uPeriferiju ? 'DMA_DINC_FIXED' : 'DMA_DINC_INCREMENTED'};
        c.Init.SrcDataWidth = ${s};
        c.Init.DestDataWidth = ${uPeriferiju ? 'DMA_DEST_DATAWIDTH_WORD' : d};
        c.Init.SrcBurstLength = 1;
        c.Init.DestBurstLength = 1;
        c.Init.TransferAllocatedPort = DMA_SRC_ALLOCATED_PORT0 | DMA_DEST_ALLOCATED_PORT0;
        c.Init.TransferEventMode = DMA_TCEM_BLOCK_TRANSFER;
        c.Init.Mode = DMA_NORMAL;
        c.TriggerConfig.TriggerPolarity = DMA_TRIG_POLARITY_MASKED;
        c.DataHandlingConfig.DataExchange = DMA_EXCHANGE_NONE;
        c.DataHandlingConfig.DataAlignment = DMA_DATA_RIGHTALIGN_ZEROPADDED;
        HAL_DMAEx_List_BuildNode(&c, &cvor);
        HAL_DMAEx_List_InsertNode(&lista, NULL, &cvor);
        HAL_DMAEx_List_SetCircularMode(&lista);
        ${rucka}.Instance = ${k};
        ${rucka}.InitLinkedList.Priority = DMA_HIGH_PRIORITY;
        ${rucka}.InitLinkedList.LinkStepMode = DMA_LSM_FULL_EXECUTION;
        ${rucka}.InitLinkedList.LinkAllocatedPort = DMA_LINK_ALLOCATED_PORT0;
        ${rucka}.InitLinkedList.TransferEventMode = DMA_TCEM_BLOCK_TRANSFER;
        ${rucka}.InitLinkedList.LinkedListMode = DMA_LINKEDLIST_CIRCULAR;
        HAL_DMAEx_List_Init(&${rucka});
        HAL_DMAEx_List_LinkQ(&${rucka}, &lista);
        __HAL_LINKDMA(h, ${polje}, ${rucka});
        HAL_NVIC_SetPriority(${k}_IRQn, 0, 0); HAL_NVIC_EnableIRQ(${k}_IRQn);
    }`;
};

/**
 * @param {{ ima: Set<string>, trazi: Set<string> }} p имена из корисникових датотека
 * @param {string} izvor њихов текст
 * @returns {{ tekst: string, napomene: string[] }}
 */
export function dopuna({ ima, trazi }, izvor = '') {
  const nema = (i) => !ima.has(i), treba = (i) => trazi.has(i) && nema(i);
  const rucke = (pocetak) => [...ima].filter((i) => i.startsWith(pocetak) && /^\d+$/.test(i.slice(pocetak.length))).map((i) => [i, +i.slice(pocetak.length)]).sort((a, b) => a[1] - b[1]);
  const prekidac = [], deklaracije = new Set(), l = [], sredisnji = new Set();
  const nozica = ([port, broj, af], rezim = 'GPIO_MODE_AF_PP') => `nozica(GPIO${port}, ${broj}, ${af}, ${rezim});`;
  const obrada = (prekid, rucka, tip, poziv) => {
    if (nema(`${prekid}_IRQHandler`)) prekidac.push(`void ${prekid}_IRQHandler(void) { ${poziv}(&${rucka}); }`);
    deklaracije.add(`extern ${tip} ${rucka};`);
  };
  const ukljuciPrekid = (i, p = 5) => `HAL_NVIC_SetPriority(${i}_IRQn, ${p}, 0); HAL_NVIC_EnableIRQ(${i}_IRQn);`;

  const tim = rucke('htim'), uart = [...rucke('huart'), ...rucke('hlpuart')], i2c = rucke('hi2c'), spi = rucke('hspi'), adc = rucke('hadc'), dac = rucke('hdac');
  for (const [r, n] of tim) for (const i of timPrekidi(n)) obrada(i, r, 'TIM_HandleTypeDef', 'HAL_TIM_IRQHandler');
  for (const [r, n] of uart) obrada(r.startsWith('hlp') ? `LPUART${n}` : [4, 5].includes(n) ? `UART${n}` : `USART${n}`, r, 'UART_HandleTypeDef', 'HAL_UART_IRQHandler');
  for (const [r, n] of i2c) { obrada(`I2C${n}_EV`, r, 'I2C_HandleTypeDef', 'HAL_I2C_EV_IRQHandler'); obrada(`I2C${n}_ER`, r, 'I2C_HandleTypeDef', 'HAL_I2C_ER_IRQHandler'); }
  for (const [r, n] of spi) obrada(`SPI${n}`, r, 'SPI_HandleTypeDef', 'HAL_SPI_IRQHandler');
  for (const [r, n] of adc) obrada(`ADC${n}`, r, 'ADC_HandleTypeDef', 'HAL_ADC_IRQHandler');
  for (const [r, n] of dac) obrada(`DAC${n}`, r, 'DAC_HandleTypeDef', 'HAL_DAC_IRQHandler');
  for (const i of ima) {
    const m = i.match(/^handle_GPDMA(\d)_Channel(\d)$/);
    if (m) obrada(`GPDMA${m[1]}_Channel${m[2]}`, i, 'DMA_HandleTypeDef', 'HAL_DMA_IRQHandler');
  }
  if (ima.has('HAL_GPIO_EXTI_Falling_Callback') || ima.has('HAL_GPIO_EXTI_Rising_Callback')) {
    for (let i = 0; i < 16; i++) if (nema(`EXTI${i}_IRQHandler`)) prekidac.push(`void EXTI${i}_IRQHandler(void) { HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_${i}); }`);
  } else if (trazi.has('BSP_PB_Init') && nema('EXTI13_IRQHandler')) prekidac.push('void EXTI13_IRQHandler(void) { BSP_PB_IRQHandler(BUTTON_USER); }');

  const msp = (ime, tip, telo) => { if (nema(ime) && telo) sredisnji.add(`void ${ime}(${tip}* h) {\n${telo}\n}`); };
  const grane = (lista, telo) => lista.map(([, n]) => telo(n)).filter(Boolean).map((t) => `    ${t}`).join('\n');
  if (tim.length) {
    const baza = grane(tim, (n) => `if (h->Instance == TIM${n}) { __HAL_RCC_TIM${n}_CLK_ENABLE(); ${timPrekidi(n).map((i) => ukljuciPrekid(i)).join(' ')} }`);
    for (const v of ['Base', 'PWM', 'OC', 'IC', 'OnePulse', 'Encoder']) if (trazi.has(`HAL_TIM_${v}_Init`)) msp(`HAL_TIM_${v}_MspInit`, 'TIM_HandleTypeDef', baza);
    if (trazi.has('HAL_TIM_MspPostInit')) msp('HAL_TIM_MspPostInit', 'TIM_HandleTypeDef', grane(tim, (n) => TIM_NOZICE[n] && `if (h->Instance == TIM${n}) { ${TIM_NOZICE[n].map((x) => nozica(x)).join(' ')} }`) || '    (void)h;');
  }
  const uartIme = ([r, n]) => (r.startsWith('hlp') ? `LPUART${n}` : [4, 5].includes(n) ? `UART${n}` : `USART${n}`);
  const saNozicama = (lista, tip, ime, nozice, prekidi, rezim) => {
    if (lista.length) msp(ime, tip, lista.map((x) => { const p = x[2]; return `    if (h->Instance == ${p}) { __HAL_RCC_${p}_CLK_ENABLE(); ${(nozice[p] ?? []).map((z) => nozica(z, rezim)).join(' ')} ${prekidi(p).map((i) => ukljuciPrekid(i)).join(' ')} }`; }).join('\n'));
  };
  saNozicama(uart.map((x) => [...x, uartIme(x)]), 'UART_HandleTypeDef', 'HAL_UART_MspInit', UART_NOZICE, (p) => [p]);
  saNozicama(i2c.map((x) => [...x, `I2C${x[1]}`]), 'I2C_HandleTypeDef', 'HAL_I2C_MspInit', I2C_NOZICE, (p) => [`${p}_EV`, `${p}_ER`], 'GPIO_MODE_AF_OD');
  saNozicama(spi.map((x) => [...x, `SPI${x[1]}`]), 'SPI_HandleTypeDef', 'HAL_SPI_MspInit', SPI_NOZICE, (p) => [p]);

  // Ручке GPDMA стоје у main.c, али шта је на који канал везано пише само у stm32h5xx_hal_msp.c.
  const napomene = [], slobodne = [...ima].filter((i) => /^handle_GPDMA\d_Channel\d$/.test(i)).sort();
  const uzmiDma = (poziv, opis) => {
    if (!trazi.has(poziv) || !slobodne.length) return null;
    const niz = izvor.match(new RegExp(`${poziv}\\s*\\([^;]*?\\(\\s*(?:const\\s+)?uint32_t\\s*\\*\\s*\\)\\s*&?\\s*(\\w+)`))?.[1];
    const bita = +(niz && izvor.match(new RegExp(`\\buint(8|16|32)_t\\b[^;()]*\\b${niz}\\s*\\[`))?.[1] || 32);
    napomene.push(`Нема stm32h5xx_hal_msp.c, па је ${opis} преко DMA подешен по претпоставци: кружно, по ${bita} бита. Ако је код тебе друкчије, додај ту датотеку.`);
    return bita;
  };
  const adcDma = adc.length && nema('HAL_ADC_MspInit') && uzmiDma('HAL_ADC_Start_DMA', 'ADC');
  const zaAdc = adcDma && slobodne.pop();
  const dacDma = dac.length && nema('HAL_DAC_MspInit') && uzmiDma('HAL_DAC_Start_DMA', 'DAC');
  if (adc.length) msp('HAL_ADC_MspInit', 'ADC_HandleTypeDef', `    (void)h; __HAL_RCC_ADC_CLK_ENABLE(); ${adc.map(([, n]) => ukljuciPrekid(`ADC${n}`)).join(' ')}${
    zaAdc ? `\n${dma({ rucka: zaAdc, zahtev: 'GPDMA1_REQUEST_ADC1', polje: 'DMA_Handle', uPeriferiju: false, bita: adcDma })}` : ''}`);
  if (dac.length) msp('HAL_DAC_MspInit', 'DAC_HandleTypeDef', ['    (void)h; __HAL_RCC_DAC1_CLK_ENABLE();',
    ...(dacDma ? slobodne.slice(0, 2).map((rucka, i) => dma({ rucka, zahtev: `GPDMA1_REQUEST_DAC1_CH${i + 1}`, polje: `DMA_Handle${i + 1}`, uPeriferiju: true, bita: dacDma })) : [])].join('\n'));

  l.push('/* Ово допуњује емулатор: део који у STM32CubeIDE пројекту прави CubeMX. */', '#include "main.h"', '', ...deklaracije, '');
  const tela = [...sredisnji].join('\n');
  if (tela.includes('nozica(')) {
    l.push(`static void nozica(GPIO_TypeDef* port, int broj, int af, uint32_t rezim) {
    GPIO_InitTypeDef g = {0};
    __HAL_RCC_GPIOA_CLK_ENABLE(); __HAL_RCC_GPIOB_CLK_ENABLE(); __HAL_RCC_GPIOC_CLK_ENABLE();
    g.Pin = 1u << broj; g.Mode = rezim; g.Pull = rezim == GPIO_MODE_AF_OD ? GPIO_PULLUP : GPIO_NOPULL; g.Speed = GPIO_SPEED_FREQ_HIGH; g.Alternate = af;
    HAL_GPIO_Init(port, &g);
}`);
  }
  if (nema('SysTick_Handler')) l.push('void SysTick_Handler(void) { HAL_IncTick(); HAL_SYSTICK_IRQHandler(); }');
  if (nema('Error_Handler')) l.push('void Error_Handler(void) { __disable_irq(); for (;;) {} }');
  if (nema('main') || treba('SystemClock_Config')) if (nema('SystemClock_Config')) l.push(TAKT);
  if (nema('HardFault_Handler')) l.push('void HardFault_Handler(void) { for (;;) {} }');
  l.push(tela, ...prekidac);
  if (nema('main')) {
    const pozovi = ['srb_rucke_pokreni', 'srbin_glavni'].filter((i) => ima.has(i) || ima.has('_Z17srb_rucke_pokreniv') && i === 'srb_rucke_pokreni');
    if (pozovi.length) {
      const pravo = (i) => (i === 'srb_rucke_pokreni' && !ima.has(i) ? '_Z17srb_rucke_pokreniv' : i);
      l.push(...pozovi.map((i) => `void ${pravo(i)}(void);`), `int main(void) {\n    HAL_Init();\n    SystemClock_Config();\n${pozovi.map((i) => `    ${pravo(i)}();`).join('\n')}\n    for (;;) {}\n}`);
    }
  }
  return { tekst: `${l.filter((x) => x !== '').join('\n')}\n`, napomene };
}
