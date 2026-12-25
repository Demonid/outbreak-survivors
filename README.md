# Outbreak Survivors — Horda Zombie

Juego de supervivencia de hordas **3D WebGL (low-poly / voxel isométrico)** estilo *Vampire Survivors* en el navegador. Construido con TypeScript, Vite, **Three.js** (con fallback automático a Canvas 2D), overlay proyectado para daño/HUD y audio sintético Web Audio API.

## Características

- **Gráficos 3D WebGL en Three.js**: iluminación dinámica, sombras suaves (`PCFSoftShadowMap`), niebla atmosférica (`FogExp2`), farolas/estrobos, modelos articulados para los 4 supervivientes y 2 jefes, e instanciación optimizada para cientos de zombis y efectos visuales.
- **3 ángulos de cámara en vivo**: **Isométrica**, **Táctica** y **Cenital** (cambia con `C` o el botón `3D` del HUD).

- **4 supervivientes jugables** con armas iniciales y bonificaciones únicas (Elena, Marcus, Lin y Rico).
- **2 escenarios** con ambientación, paletas y hordas diferenciadas: **Autopista** (`highway`) y **Hospital** (`hospital`).
- **8 armas base y 8 evoluciones devastadoras** al combinar el arma a nivel 8 con su pasiva correspondiente y abrir un cofre de jefe.
- **11 objetos pasivos**, barriles/cajas destructibles, objetos tácticos (`medkit`, imán, bomba EMP, granada criogénica) y jefes finales.
- **Tienda de mejoras permanentes** guardada en `localStorage` usando chatarra (`scrap`).
- **Controles táctiles** (joystick virtual) para móvil y pantalla completa adaptable.

## Controles

| Acción | Escritorio | Móvil / Táctil (Android) | Control Xbox (PC / Bluetooth) |
| --- | --- | --- | --- |
| Moverse | `WASD` o flechas | Joystick virtual (arrastra) | Stick izquierdo (analógico) o D-Pad |
| Confirmar / Saltar cofre | Clic / `Space` / `Enter` | Toque | `A` |
| Volver / Cerrar / Reanudar | `Esc` | Botón | `B` |
| Relanzar (subida de nivel) | Clic en Relanzar | Toque en Relanzar | `X` |
| Pausa | `Esc` o `P` | Botón de pausa en HUD | `Start / Menu` |
| Cambiar cámara 3D | `C` o botón `3D` | Botón `3D` en HUD | `Y` o `RB` |
| Silenciar audio / vibración | `M` o botón de sonido | Botón de sonido en HUD | `Back / View` |

### Instalar en Android (PWA) y modo pantalla completa

- Abre la URL de GitHub Pages en **Chrome para Android**.
- Pulsa **INSTALAR APP** en la pantalla de título (o en el menú `⋮` → **Añadir a pantalla de inicio**) para instalarla como aplicación a pantalla completa con soporte offline básico (`sw.js`).
- Durante la partida, la pantalla se mantiene encendida automáticamente (*Wake Lock*), el audio/háptica se activan al primer toque y el joystick virtual multi-táctil no interfiere con los botones del HUD.
- La cámara 3D se adapta automáticamente al modo vertical (*portrait*) y el HUD se compacta en modo horizontal (*landscape*).
- Empareja cualquier **Control Xbox** por Bluetooth con tu Android o PC para jugar con movimiento analógico, navegación completa de menús y vibración háptica (*dual-rumble*).

## Las 8 evoluciones de armas

Lleva el arma base a **nivel 8**, obtén la **pasiva requerida** y recoge un **cofre** para evolucionarla:

| Arma base | Pasiva requerida | Evolución | Efecto destacado |
| --- | --- | --- | --- |
| **Machete Oxidado** (`machete`) | Botiquín (`med_pouch`) | **Sierra Sangrienta** (`bloodsaw`) | Tajos carmesí con críticos y curación al criticar |
| **Pistola 9mm** (`pistol`) | Adrenalina (`adrenaline`) | **Subfusil Vector** (`vector`) | Ráfagas ultrarrápidas con perforación |
| **Cuchillos Arrojadizos** (`knives`) | Cañón Estriado (`rifled_barrel`) | **Lluvia de Agujas** (`needlestorm`) | Torrente continuo de proyectiles veloces |
| **Cóctel Molotov** (`molotov`) | Tanque de Napalm (`napalm_tank`) | **Infierno Químico** (`napalm_hell`) | Charcos de napalm azul que se desplazan hacia ti |
| **Sierras Orbitales** (`saws`) | Batería de Litio (`lithium_battery`) | **Anillo Triturador** (`shredder_ring`) | Anillo orbital permanente de sierras en llamas |
| **Nube de Cloro** (`chlorine`) | Suero Regenerador (`regen_serum`) | **Plaga Inversa** (`bio_plague`) | Bio-aura carmesí extensa con robo de vida |
| **Bobina Tesla** (`tesla`) | Doble Cargador (`double_mag`) | **Tormenta EMP** (`emp_storm`) | Rayos dobles con aturdimiento y empuje |
| **Escopeta Recortada** (`shotgun`) | Munición Hueca (`hollow_ammo`) | **Cañón de Metralla** (`shrapnel_cannon`) | Anillo explosivo 360° de metralla perforante |

*(Consulta la lista exacta y descripciones detalladas en `src/data/weapons.ts` dentro del juego.)*

## Desarrollo local

Requisitos: Node.js 20+ (recomendado 22) y npm.

```bash
npm install
npm run dev
```

Compilar y comprobar tipos:

```bash
npm run build
npm run preview
```

## Publicar en GitHub Pages

El repositorio incluye un flujo automático en `.github/workflows/deploy.yml` y `vite.config.ts` configurado con `base: './'`.

1. Crea un repositorio nuevo en GitHub (por ejemplo `outbreak-survivors`).
2. Sube el proyecto a la rama `main`:
   ```bash
   git add .
   git commit -m "feat: initial Outbreak Survivors release"
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/outbreak-survivors.git
   git push -u origin main
   ```
3. En GitHub, abre **Settings → Pages**.
4. En **Build and deployment → Source**, selecciona **GitHub Actions**.
5. Cada `push` a `main` ejecutará `npm ci`, `npm run build` y publicará `./dist` automáticamente.
6. Cuando finalice el workflow en la pestaña **Actions**, tu juego estará disponible en:
   `https://<tu-usuario>.github.io/outbreak-survivors/`
