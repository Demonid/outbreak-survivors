import type {
  BossRadioCallout,
  CharacterId,
  EnemyTypeId,
  StageId,
  StoryEmotion,
  StoryLine,
  StoryScene,
  StorySpeakerId,
} from '../types';

interface SpeakerMeta {
  name: string;
  roleTag: string;
  accentColor: string;
}

const SPEAKER_META: Record<StorySpeakerId, SpeakerMeta> = {
  elena: { name: 'Elena Vargas', roleTag: 'Superviviente', accentColor: '#dc2626' },
  marcus: { name: 'Marcus Cole', roleTag: 'Oficial SWAT', accentColor: '#84cc16' },
  lin: { name: 'Dra. Lin Chen', roleTag: 'Viróloga', accentColor: '#38bdf8' },
  rico: { name: 'Rico Mendoza', roleTag: 'Mecánico', accentColor: '#f59e0b' },
  command: { name: 'Comando Égida', roleTag: 'Frecuencia Segura', accentColor: '#22c55e' },
  patient_zero: { name: 'Paciente Cero', roleTag: 'Transmisión Corrupta', accentColor: '#ef4444' },
};

function makeLine(
  speaker: StorySpeakerId,
  side: 'left' | 'right',
  emotion: StoryEmotion,
  text: string,
  extra?: Partial<Pick<StoryLine, 'shout' | 'shake' | 'flash' | 'roleTag' | 'accentColor'>>,
): StoryLine {
  const meta = SPEAKER_META[speaker];
  return {
    speaker,
    speakerName: meta.name,
    roleTag: extra?.roleTag ?? meta.roleTag,
    side,
    emotion,
    text,
    accentColor: extra?.accentColor ?? meta.accentColor,
    shout: extra?.shout,
    shake: extra?.shake,
    flash: extra?.flash,
  };
}

function otherChar(lead: CharacterId, preferred: CharacterId, fallback: CharacterId): CharacterId {
  return lead === preferred ? fallback : preferred;
}

const LEAD_QUIP_HIGHWAY: Record<CharacterId, string> = {
  elena: 'Machete en mano y paso firme. Nadie me frena en esta carretera.',
  marcus: 'Seguro quitado, cargador lleno. Vamos a abrir brecha en la Ruta 9.',
  lin: 'La carga viral aquí es brutal… pero debemos cruzar vivos.',
  rico: '¡Qué desastre de tráfico! Si encuentro chatarra, me armo una sierra nueva.',
};

const LEAD_QUIP_CLOSE: Record<CharacterId, string> = {
  elena: '¡Que vengan! No doy ni un paso atrás.',
  marcus: '¡Formación cerrada! ¡Fuego a discreción!',
  lin: '¡Mantengan la distancia! Sus fluidos son letales.',
  rico: '¡Perfecto, justo cuando se pone divertido!',
};

const LEAD_HOSPITAL_ARGUE: Record<CharacterId, string> = {
  elena: '¿Entrar ahí a oscuras por unos tubos de ensayo? ¡Es un suicidio!',
  marcus: 'Negativo, doctora. Mis órdenes son asegurar civiles, no muestras.',
  lin: '¡Sin esa sangre nunca habrá cura! Me juego el cuello si hace falta.',
  rico: '¿Oyen ese chirrido metálico? Digan que es un ascensor viejo…',
};

const LEAD_SUBWAY_SPOT: Record<CharacterId, string> = {
  elena: '¡Alto! En el fondo del túnel… docenas de ojos brillando.',
  marcus: '¡Contactos al frente y en el techo! Son sabuesos infectados.',
  lin: 'El aire huele a ozono y adrenalina mutada. Se mueven en manada.',
  rico: '¡Mala noticia! La luz no los ahuyentó… ¡les marcó la cena!',
};

const LEAD_BIOLAB_STAND: Record<CharacterId, string> = {
  elena: 'Si esto termina hoy, quiero ver caer a ese monstruo con mis ojos.',
  marcus: 'Égida, sella el perímetro exterior. Nosotros acabamos con esto aquí.',
  lin: 'Yo ayudé a diseñar los protocolos de contención… ¡yo voy a borrarlo!',
  rico: '¡Todas las herramientas listas! Vamos a desconectar al jefe del brote.',
};

export function getStageIntroScene(stageId: StageId, leadChar: CharacterId): StoryScene {
  if (stageId === 'highway') {
    const wing = otherChar(leadChar, 'marcus', 'elena');
    return {
      id: 'intro_highway',
      chapterTag: 'CAPÍTULO 1',
      title: 'Bloqueo en la Ruta 9',
      stageId: 'highway',
      lines: [
        makeLine(leadChar, 'left', 'neutral', LEAD_QUIP_HIGHWAY[leadChar]),
        makeLine(
          wing,
          'right',
          'alert',
          '¡Los autos bloquean tres carriles! El punto de extracción cayó hace una hora.',
        ),
        makeLine(
          'command',
          'right',
          'radio',
          'Escuadrón, aquí Comando Égida. La cuarentena se rompió en el sector norte.',
        ),
        makeLine(
          'command',
          'right',
          'radio',
          'Aguanten 15 minutos en la autopista. Estamos redirigiendo al equipo pesado.',
        ),
        makeLine(
          leadChar,
          'left',
          'smirk',
          '¿Quince minutos rodeados de cadáveres? Me alcanza y me sobra.',
        ),
        makeLine(
          'rico',
          'right',
          'shock',
          '¡Eh, no arranquen sin mí! Una jauría entera acaba de saltar la barricada.',
          { shout: '¡CONTACTO!', shake: true, flash: true },
        ),
        makeLine(leadChar, 'left', 'angry', LEAD_QUIP_CLOSE[leadChar]),
      ],
    };
  }

  if (stageId === 'hospital') {
    const debater = otherChar(leadChar, 'marcus', 'elena');
    return {
      id: 'intro_hospital',
      chapterTag: 'CAPÍTULO 2',
      title: 'Ala B: Código Negro',
      stageId: 'hospital',
      lines: [
        makeLine(
          'lin',
          'right',
          'alert',
          'El Ala B guarda las muestras originales de sangre. ¡Sin ellas no hay vacuna!',
        ),
        makeLine(leadChar, 'left', 'angry', LEAD_HOSPITAL_ARGUE[leadChar]),
        makeLine(
          debater,
          'right',
          'neutral',
          'Los pasillos son una trampa estrecha. Si nos encierran, nadie sale vivo.',
        ),
        makeLine(
          'command',
          'right',
          'radio',
          'Atención: la sala de cuarentena reportó +25% de suministros y chatarra intacta.',
        ),
        makeLine(
          'lin',
          'right',
          'smirk',
          '¿Escuchaste? Datos vitales y equipo. Solo tenemos que despejar el corredor.',
        ),
        makeLine(
          debater,
          'right',
          'shock',
          '¡Silencio! Escuchen ese acero arrastrándose por el suelo del pasillo…',
          { shout: '¡CÓDIGO NEGRO!', shake: true, flash: true },
        ),
        makeLine(leadChar, 'left', 'alert', LEAD_QUIP_CLOSE[leadChar]),
      ],
    };
  }

  if (stageId === 'subway') {
    const scout = otherChar(leadChar, 'elena', 'marcus');
    return {
      id: 'intro_subway',
      chapterTag: 'CAPÍTULO 3',
      title: 'Último Tren al Infierno',
      stageId: 'subway',
      lines: [
        makeLine(
          'rico',
          'right',
          'smirk',
          '¡Listo! Puenteé la caja de fusibles. Línea 4 vuelve a tener energía.',
        ),
        makeLine(
          leadChar,
          'left',
          'alert',
          'Las luces cian parpadean demasiado… algo está mordiendo el cableado.',
        ),
        makeLine(
          'command',
          'right',
          'radio',
          'Precaución: el túnel lleva directo al laboratorio subterráneo Bio-Zero.',
        ),
        makeLine(
          scout,
          'right',
          'neutral',
          'Hay un vagón oxidado al norte. No cabemos todos, habrá que pelear en las vías.',
        ),
        makeLine(leadChar, 'left', 'shock', LEAD_SUBWAY_SPOT[leadChar]),
        makeLine(
          'rico',
          'right',
          'shock',
          '¡Viene una estampida por ambos extremos del andén! ¡A cubierto!',
          { shout: '¡EMBOSCADA!', shake: true, flash: true },
        ),
        makeLine(leadChar, 'left', 'angry', LEAD_QUIP_CLOSE[leadChar]),
      ],
    };
  }

  // Capítulo 4: biolab
  const backup = otherChar(leadChar, 'marcus', 'rico');
  return {
    id: 'intro_biolab',
    chapterTag: 'CAPÍTULO 4',
    title: 'La Verdad en el Núcleo',
    stageId: 'biolab',
    lines: [
      makeLine(
        leadChar,
        'left',
        'alert',
        'Llegamos a Bio-Zero… pero esos tanques verdes no son de contención médica.',
      ),
      makeLine(
        'lin',
        'right',
        'shock',
        '¡Imposible! ¡Esas cápsulas tienen códigos de incubación! ¡No fue un accidente!',
      ),
      makeLine(
        'lin',
        'right',
        'angry',
        '¡El Paciente Cero no se contagió! ¡Lo fabricaron aquí abajo!',
      ),
      makeLine(
        backup,
        'right',
        'angry',
        '¡Comando Égida! ¿Qué diablos nos mandaron a limpiar?!',
      ),
      makeLine(
        'command',
        'right',
        'radio',
        '—KZZT— …señal interceptada… autorización revocada…',
      ),
      makeLine(
        'patient_zero',
        'right',
        'angry',
        'Bienvenidos al nido, pequeños sobrevivientes. La evolución empieza hoy.',
      ),
      makeLine(
        'command',
        'right',
        'shock',
        '¡Puertas blindadas sellándose! ¡Purga automática iniciada!',
        { shout: '¡PROTOCOLO CERO!', shake: true, flash: true },
      ),
      makeLine(leadChar, 'left', 'angry', LEAD_BIOLAB_STAND[leadChar]),
    ],
  };
}

export function getStageVictoryScene(stageId: StageId, leadChar: CharacterId): StoryScene {
  if (stageId === 'highway') {
    const partner = otherChar(leadChar, 'marcus', 'elena');
    return {
      id: 'victory_highway',
      chapterTag: 'EPÍLOGO · CAP. 1',
      title: 'Ruta 9 Despejada',
      stageId: 'highway',
      lines: [
        makeLine(leadChar, 'left', 'smirk', '¡Se acabó! La autopista es nuestra… por ahora.'),
        makeLine(
          partner,
          'right',
          'alert',
          'Bien hecho, pero revisa la radio: la Dra. Lin acaba de emitir señal desde el hospital.',
        ),
        makeLine(
          'command',
          'right',
          'radio',
          'Buen trabajo. Siguiente objetivo: Ala B del Hospital Abandonado.',
        ),
        makeLine(leadChar, 'left', 'neutral', 'Recarguemos y avancemos antes de que caiga la noche.'),
      ],
    };
  }

  if (stageId === 'hospital') {
    return {
      id: 'victory_hospital',
      chapterTag: 'EPÍLOGO · CAP. 2',
      title: 'Muestras Recuperadas',
      stageId: 'hospital',
      lines: [
        makeLine('lin', 'right', 'smirk', '¡Las muestras están intactas! Espera… esta firma genética no es natural.'),
        makeLine(leadChar, 'left', 'alert', '¿Qué encontraste en ese escáner, doctora?'),
        makeLine(
          'lin',
          'right',
          'shock',
          'Las coordenadas de origen apuntan bajo tierra… ¡al túnel del Metro Subterráneo!',
        ),
        makeLine(
          'rico',
          'right',
          'smirk',
          'Genial, siempre quise probar mis sierras en un vagón fantasma.',
        ),
      ],
    };
  }

  if (stageId === 'subway') {
    const ally = otherChar(leadChar, 'rico', 'elena');
    return {
      id: 'victory_subway',
      chapterTag: 'EPÍLOGO · CAP. 3',
      title: 'Puerta a Bio-Zero',
      stageId: 'subway',
      lines: [
        makeLine(leadChar, 'left', 'neutral', 'Silencio al fin… la estampida en las vías quedó atrás.'),
        makeLine(
          ally,
          'right',
          'alert',
          'Miren al final del andén: una compuerta blindada con el sello «BIO-ZERO».',
        ),
        makeLine(
          'command',
          'right',
          'radio',
          'Si cruzan esa puerta no hay vuelta atrás. Ahí está la raíz del brote.',
        ),
        makeLine(
          leadChar,
          'left',
          'angry',
          'Mejor. Terminemos con el Paciente Cero de una vez por todas.',
        ),
      ],
    };
  }

  // Final victory epilogue: biolab
  const squad = otherChar(leadChar, 'lin', 'marcus');
  return {
    id: 'victory_biolab',
    chapterTag: 'EPÍLOGO FINAL',
    title: 'Fin del Brote',
    stageId: 'biolab',
    lines: [
      makeLine(leadChar, 'left', 'smirk', 'Cayó… Paciente Cero ya no se mueve. ¡Lo logramos!'),
      makeLine(
        squad,
        'right',
        'smirk',
        'Las luces de emergencia pasan a verde. ¡El núcleo viral está desactivado!',
      ),
      makeLine(
        'command',
        'right',
        'radio',
        'Compuertas abiertas. Helicóptero Égida Uno en descenso sobre la azotea.',
        { shout: '¡EXTRACCIÓN!', shake: true, flash: true },
      ),
      makeLine(
        'rico',
        'right',
        'smirk',
        '¿Alguien más necesita vacaciones… lejos de cualquier zombi?',
      ),
      makeLine(leadChar, 'left', 'smirk', 'Sobrevivimos al apocalipsis. Vámonos a casa.'),
    ],
  };
}

export function getBossCallout(bossType: EnemyTypeId, leadChar: CharacterId): BossRadioCallout {
  if (bossType === 'patient_zero') {
    return {
      speaker: 'patient_zero',
      speakerName: SPEAKER_META.patient_zero.name,
      emotion: 'angry',
      text: 'Mi sangre es el futuro. ¡Nadie sale vivo de Bio-Zero!',
    };
  }

  if (bossType === 'butcher_boss') {
    const lineByLead: Record<CharacterId, BossRadioCallout> = {
      elena: {
        speaker: 'elena',
        speakerName: SPEAKER_META.elena.name,
        emotion: 'alert',
        text: '¡El Carnicero Hazmat! ¡Esquiven su embestida y disparen a distancia!',
      },
      marcus: {
        speaker: 'marcus',
        speakerName: SPEAKER_META.marcus.name,
        emotion: 'angry',
        text: '¡Blanco pesado con traje amarillo! ¡Fuego concentrado al Carnicero!',
      },
      lin: {
        speaker: 'lin',
        speakerName: SPEAKER_META.lin.name,
        emotion: 'shock',
        text: '¡Mutación blindada! ¡Ese Carnicero trae un cofre de suministros!',
      },
      rico: {
        speaker: 'rico',
        speakerName: SPEAKER_META.rico.name,
        emotion: 'smirk',
        text: '¡Ese grandulón trae un cuchillo enorme! ¡Derríbalo por su cofre!',
      },
    };
    return lineByLead[leadChar];
  }

  return {
    speaker: 'command',
    speakerName: SPEAKER_META.command.name,
    emotion: 'radio',
    text: '¡Alerta biológica! Firma de amenaza superior detectada en el sector.',
  };
}
