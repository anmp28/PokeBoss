# Evento Especial de Navidad: Asalto Invernal (Santa Boss Rush) en PokéBoss

Plan arquitectónico y de diseño para integrar el evento navideño temporal en PokéBoss, introduciendo un nuevo modo de asalto contrarreloj de 3 minutos con multiplicador de combo, jefes invernales, regalos misteriosos en combate, tienda de evento con la divisa "Copos de Nieve", variante exclusiva de Pikachu Navideño, título de perfil "Cazador Invernal", tarjeta social para compartir retos y código promocional `NAVIDAD2026`.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Decisiones de diseño confirmadas mediante la clarificación inicial:
> 1. **Divisa oficial del evento**: `Copos de Nieve` (se almacena de forma persistente en `save.snowflakes` y se obtiene al derrotar jefes invernales, recoger regalos misteriosos y según el rango final).
> 2. **Variante festiva exclusiva**: `Pikachu Navideño con gorro de Santa` (desbloqueable en la Tienda Navideña por 250 Copos, con renderizado visual festivo, estadísticas potenciadas y ataque temático *Presente*).
> 3. **Límite de tiempo del asalto**: `3 minutos` (180 segundos contrarreloj de alta intensidad con multiplicador de combo acumulable que se reinicia si el jugador recibe daño).
> 4. **Compatibilidad total de guardado**: Toda la progresión del evento se integra sin alterar el esquema de Supabase ni romper partidas existentes (`save.snowflakes`, `save.variants`, `save.titles`, `save.promos`).

---

## 1. Overview & Core Concept

- **Qué hace**: Añade una modalidad de juego arcade invernal accesible desde el Hub Principal mediante un banner festivo. Los jugadores disponen de 180 segundos para derrotar tantas oleadas de jefes helados como sea posible, manteniendo combos de impactos para disparar su puntuación mientras esquivan ventiscas y recogen regalos con efectos positivos o apuestas de riesgo.
- **Audiencia y contexto**: Jugadores veteranos que buscan un reto contrarreloj ágil de 3 minutos y nuevos jugadores atraídos por el evento festivo y el código promocional.
- **Valor diferencial**: Partidas rápidas y rejugables que otorgan Copos de Nieve para canjear recompensas permanentes (skin festiva, emblema de perfil y boletos gacha), culminando en una tarjeta de resumen diseñada para compartir marcas y retar a amigos en Discord y redes.

---

## 2. User Experience & Visual Design

### Flujo del Jugador (Paso a Paso)
1. **Acceso desde el Hub Principal**:
   - En `scr-boss-hub`, junto al botón del Guantelete Infinito, se destaca la tarjeta del evento: `ASALTO INVERNAL · EVENTO NAVIDAD` con efecto de escarcha y badge temporal `3 MINUTOS · COPAS Y REGALOS`.
   - Se muestra un contador permanente de `Copos de Nieve` en la barra superior junto a monedas y tickets, y un botón directo a la `Tienda Navideña`.
2. **Entrada al Coliseo Helado**:
   - Cuenta atrás cinemática (3, 2, 1, ¡ASALTO INVERNAL!) y música festiva de batalla en arena de hielo con partículas de nieve sutiles en suspensión.
3. **Mecánica de Combate y Multiplicador de Combo**:
   - **HUD Superior**: Reloj contrarreloj de 3:00 con cuenta regresiva en color dorado/ámbar, medidor de puntos totales y multiplicador de combo actual (`x1.0`, `x1.5` a los 10 golpes, `x2.0` a los 25, `x3.0` a los 50+).
   - Si el jugador recibe un golpe de un jefe o peligro, el combo vuelve a `x1.0`, pero la marca de *Mejor Combo* queda registrada.
4. **Jefes y Peligros Invernales**:
   - **Oleada 1**: *Santa Delibird* (dex 225) lanza regalos sorpresa que estallan en fragmentos de escarcha o sueltan copos.
   - **Oleada 2**: *Abomasnow / Coloso de las Nieves* (dex 460 / 378) activa escudos de hielo y ondas expansivas polares.
   - **Oleada 3**: *Articuno Glacial* (dex 144) desata rayos congelantes cruzados y ventiscas móviles.
   - **Oleada 4**: *Kyurem Dragón del Cero Absoluto* (dex 646) con meteoros de granizo y barreras glaciales de doble fase.
   - **Oleada 5+ (Frenesí Infinito)**: Fusiones invernales (ej. *Kyurem × Articuno*, *Delibird × Abomasnow*) para maximizar puntos si sobra tiempo.
5. **Regalos Misteriosos en Campo**:
   - Cada 30 segundos o al derrotar a un jefe, cae un paquete de regalo envuelto con lazo dorado en la arena.
   - Al recogerlo, activa uno de 4 estados:
     - 🛷 *Trineo Veloz*: +40% de velocidad e invulnerabilidad temporal durante 6 s.
     - ⚡ *Poder Festivo*: +50% de daño crítico y recarga acelerada durante 8 s.
     - ☕ *Chocolate Caliente*: Cura el 40% de PV máx. y limpia efectos de estado.
     - 🎲 *Regalo Travieso (Riesgo)*: +100% de puntos ganados durante 15 s, pero recibes +25% de daño extra.
6. **Pantalla de Victoria / Fin de Tiempo y Reto Social**:
   - Al llegar a 0:00 o caer en combate, se despliega la tarjeta de resultados festiva con animación de sellado:
     - Puntuación final calculada.
     - Jefes derrotados y Mejor Combo alcanzado.
     - Rango de maestría: **S** (≥150.000 pts), **A** (≥90.000 pts), **B** (≥40.000 pts), **C**.
     - Copos de Nieve ganados.
     - Botón `Copiar resultado / Compartir reto`: copia al portapapeles un texto preformateado con emojis y el enlace al juego para Discord/X.
     - Botones `Reintentar Asalto`, `Ir a la Tienda Navideña` y `Volver al Coliseo`.
7. **Tienda Navideña**:
   - Modal temático accesible desde el Hub o el final de partida con las siguientes recompensas canjeables con Copos:
     - **Pikachu Navideño (Variante con Gorro de Santa)**: 250 Copos (permanente).
     - **Título y Emblema de Perfil "Cazador Invernal"**: 150 Copos (permanente).
     - **Ticket de Invocación Gacha ×1**: 50 Copos.
     - **Boleto de Invocación Gacha ×10**: 400 Copos.
8. **Canje de Código Promocional `NAVIDAD2026`**:
   - Canjeable en el campo de códigos del menú o directamente en la vista navideña. Otorga 100 Copos de Nieve, 1.500 monedas, 5 Tickets ×1 y 1 Boleto ×10 de regalo.

### Identidad Visual y Paleta de Colores
- **Fondo Neutral Dominante (60%)**: Azul noche invernal (`#090e1f` y `#0d1730`).
- **Superficies Estructurales (30%)**: Paneles azul marino con bordes de escarcha translúcida (`rgba(164, 222, 255, 0.22)`), blanco nieve suave (`#eaf3ff`) para textos principales y rojo navideño aterciopelado (`#d8263e` / `#ff4d64`).
- **Acentos Activos (10%)**: Dorado estelar cálido (`#ffd23f` / `#ffeaa7`) y cian hielo brillante (`#7ae8ff`).
- **Efecto de Nieve**: Sistema de partículas en canvas secundario o integrado en el loop principal (~45 copos con deriva sinusoidal y opacidad suave), desactivable en modo bajo rendimiento (`G.Settings.get('calm')`).
- **Créditos**: Mantiene íntegros los créditos de **Ancor Montalvo Pena** y **JPTER78** en todos los paneles y tarjetas sociales.

---

## 3. Key Product Decisions & Trade-Offs

- **Módulo Independiente `js/systems/winter-rush.js`**:
  - *Decisión*: Implementar el modo festivo en un archivo dedicado (`winter-rush.js`) con su propia interfaz (`js/ui/winter-ui.js`), en lugar de sobrecargar `bossrush.js`.
  - *Por qué*: Evita cualquier regresión en el Guantelete Infinito existente de 16 rondas y el modo Cooperativo Online, facilitando la activación y desactivación estacional sin tocar la lógica troncal.
- **Almacenamiento Seguro en Perfil**:
  - *Decisión*: Integrar los Copos, variantes desbloqueadas y títulos en `G.Profile.save` (`save.snowflakes`, `save.variants`, `save.titles`, `save.promos`).
  - *Por qué*: Garantiza guardado local automático inmediato y sincronización transparente con Supabase sin requerir migraciones de tablas de base de datos.
- **Mecánica de Regalos en el Motor de Pickups / Hazards**:
  - *Decisión*: Reutilizar la entidad de pickups y efectos visuales de partículas para los regalos misteriosos en el suelo de la arena.
  - *Por qué*: Rendimiento de 60 FPS garantizado, colisión táctil y de teclado inmediata, y compatibilidad total con controles móviles y de PC.

---

## 4. Technical Architecture & Data Strategy

### Diagrama del Sistema

```
┌───────────────────────────────────────────────────────────────┐
│                    PokéBoss Hub Principal                     │
│    [Guantelete Infinito]      [ASALTO INVERNAL · NAVIDAD]     │
│    [Contador de Copos]        [Tienda Navideña]               │
└───────────────────────────────┬───────────────────────────────┘
                                │
                                ▼
┌───────────────────────────────────────────────────────────────┐
│                 G.WinterRush (winter-rush.js)                 │
│  ┌──────────────────────┐  ┌────────────────────────────────┐ │
│  │ Temporizador 180 s   │  │ Contador de Combo x1.0 - x3.0  │ │
│  └──────────────────────┘  └────────────────────────────────┘ │
│  ┌──────────────────────┐  ┌────────────────────────────────┐ │
│  │ Regalos Misteriosos  │  │ Oleadas: Delibird, Abomasnow,  │ │
│  │ (Buffs & Apuestas)   │  │ Articuno, Kyurem, Fusiones     │ │
│  └──────────────────────┘  └────────────────────────────────┘ │
└───────────────────────────────┬───────────────────────────────┘
                                │
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
┌───────────────────────────────┐       ┌───────────────────────────────┐
│     Resultados & Redes        │       │       Tienda Navideña         │
│  - Tarjeta Rango S/A/B/C      │       │  - Pikachu Navideño (Santa)   │
│  - Copiar Reto para Discord   │       │  - Título "Cazador Invernal"  │
│  - Conversión a Copos         │       │  - Canje de Boletos Gacha     │
└───────────────┬───────────────┘       └───────────────┬───────────────┘
                │                                       │
                ▼                                       ▼
┌───────────────────────────────────────────────────────────────┐
│              G.Profile (Perfil, Guardado y Promos)            │
│  save.snowflakes · save.variants['25_xmas'] · save.titles     │
│  Código promocional: 'NAVIDAD2026'                            │
└───────────────────────────────────────────────────────────────┘
```

### Componentes y Archivos a Modificar / Crear
1. **`js/systems/winter-rush.js` (Nuevo)**:
   - Estado del Asalto Invernal: temporizador de 180 s, combo actual, mejor combo, puntuación acumulada, oleadas de jefes invernales, generación de Regalos Misteriosos cada 30 s o por muerte de jefe, y cálculo de recompensas en Copos de Nieve.
2. **`js/ui/winter-ui.js` (Nuevo)**:
   - Interfaz de usuario del evento: HUD especial con reloj y medidor de combo, pantalla de resumen con rango (S/A/B/C), generador de texto para compartir retos al portapapeles, modal de la Tienda Navideña para canjear recompensas, y soporte para el código `NAVIDAD2026`.
3. **`js/systems/profile.js`**:
   - Soporte para `save.snowflakes`, variantes festivas (`save.variants`), títulos desbloqueados (`save.titles`) y canje local infalible de `NAVIDAD2026`.
4. **`js/ui/boss-menu.js`**:
   - Inserción de la tarjeta/banner del Asalto Invernal en el Hub Principal y badge de Copos en la barra superior.
5. **`js/entities/player.js` & `js/entities/enemy.js`**:
   - Renderizado del gorro navideño y aura festiva en Pikachu Navideño y comportamiento de ataques temáticos de los jefes de hielo (ventiscas y regalos explosivos).
6. **`css/style.css`**:
   - Estilos para la tarjeta del Asalto Invernal, modal de tienda navideña, tarjeta social de resultados y selector de títulos.
7. **`index.html` & `dev.html`**:
   - Contenedores para la tienda navideña y el resumen de asalto, carga de scripts con control de versiones.
8. **`sw.js`**:
   - Actualización de versión de caché para actualización instantánea PWA.
