/** Tonleitern für „Learn“: Kennung | Name | internationaler Name | Töne | Wirkung in Alltagsworten. */
const GROUPS: [string, string][] = [
  ['Die wichtigsten', `
minorPentatonic | Moll-Pentatonik | Minor Pentatonic | 1 ♭3 4 5 ♭7 | rockig, passt fast immer
majorPentatonic | Dur-Pentatonik | Major Pentatonic | 1 2 3 5 6 | freundlich, sonnig
blues | Blues-Tonleiter | Minor Blues | 1 ♭3 4 ♭5 5 ♭7 | rau, bluesig
majorBlues | Dur-Blues | Major Blues | 1 2 ♭3 3 5 6 | fröhlich mit Blues-Gefühl
major | Dur | Major / Ionian | 1 2 3 4 5 6 7 | hell, fröhlich
minor | Natürliches Moll | Natural Minor / Aeolian | 1 2 ♭3 4 5 ♭6 ♭7 | traurig, ernst
harmonicMinor | Harmonisch Moll | Harmonic Minor | 1 2 ♭3 4 5 ♭6 7 | dramatisch, klassisch
melodicMinor | Melodisch Moll | Melodic Minor | 1 2 ♭3 4 5 6 7 | elegant, geheimnisvoll`],
  ['Kirchentonarten', `
dorian | Dorisch | Dorian | 1 2 ♭3 4 5 6 ♭7 | cool, nachdenklich
phrygian | Phrygisch | Phrygian | 1 ♭2 ♭3 4 5 ♭6 ♭7 | düster, bedrohlich
lydian | Lydisch | Lydian | 1 2 3 ♯4 5 6 7 | verträumt, schwebend
mixolydian | Mixolydisch | Mixolydian | 1 2 3 4 5 6 ♭7 | locker, groovig
locrian | Lokrisch | Locrian | 1 ♭2 ♭3 4 ♭5 ♭6 ♭7 | beklemmend, unruhig`],
  ['Fünf Töne (Pentatonik)', `
egyptian | Ägyptisch | Egyptian / Suspended Pentatonic | 1 2 4 5 ♭7 | offen, weit
manGong | Man Gong | Blues Minor Pentatonic | 1 ♭3 4 ♭6 ♭7 | karg, schwermütig
ritsusen | Ritsusen | Yo / Ritsusen | 1 2 4 5 6 | ruhig, ländlich
dominantPentatonic | Dominant-Pentatonik | Dominant Pentatonic | 1 2 3 5 ♭7 | funkig, frech
hirajoshi | Hirajoshi | Hirajoshi | 1 2 ♭3 5 ♭6 | japanisch, melancholisch
kumoi | Kumoi | Kumoi | 1 2 ♭3 5 6 | japanisch, sanft
inSen | In Sen | In Sen | 1 ♭2 4 5 ♭7 | japanisch, geheimnisvoll
inScale | Miyako-bushi | In / Miyako-bushi | 1 ♭2 4 5 ♭6 | japanisch, wehmütig
iwato | Iwato | Iwato | 1 ♭2 4 ♭5 ♭7 | japanisch, unheimlich
ryukyu | Ryukyu | Ryukyu / Okinawan | 1 3 4 5 7 | nach Insel, verspielt
chinese | Chinesisch | Chinese | 1 3 ♯4 5 7 | glänzend, fremd
pelog | Pelog (angenähert) | Pelog / Balinese | 1 ♭2 ♭3 5 ♭6 | nach Gamelan, geheimnisvoll`],
  ['Aus Harmonisch Moll', `
locrian6 | Lokrisch ♮6 | Locrian ♮6 | 1 ♭2 ♭3 4 ♭5 6 ♭7 | unruhig, schräg
ionianSharp5 | Ionisch ♯5 | Ionian ♯5 | 1 2 3 4 ♯5 6 7 | hell, aber seltsam
dorianSharp4 | Dorisch ♯4 (Rumänisch) | Dorian ♯4 / Romanian Minor | 1 2 ♭3 ♯4 5 6 ♭7 | folkloristisch, sehnsüchtig
phrygianDominant | Phrygisch-dominant | Phrygian Dominant | 1 ♭2 3 4 5 ♭6 ♭7 | orientalisch, feurig
lydianSharp2 | Lydisch ♯2 | Lydian ♯2 | 1 ♯2 3 ♯4 5 6 7 | funkelnd, ungewohnt
ultralocrian | Ultralokrisch | Ultralocrian | 1 ♭2 ♭3 ♭4 ♭5 ♭6 ♭♭7 | sehr angespannt`],
  ['Aus Melodisch Moll', `
dorianFlat2 | Dorisch ♭2 | Dorian ♭2 | 1 ♭2 ♭3 4 5 6 ♭7 | dunkel, exotisch
lydianAugmented | Lydisch übermäßig | Lydian Augmented | 1 2 3 ♯4 ♯5 6 7 | schwebend, wie im Traum
lydianDominant | Lydisch-dominant | Lydian Dominant | 1 2 3 ♯4 5 6 ♭7 | witzig, nach Zeichentrick
mixolydianFlat6 | Mixolydisch ♭6 | Mixolydian ♭6 / Hindu | 1 2 3 4 5 ♭6 ♭7 | bittersüß
locrian2 | Lokrisch ♮2 | Half Diminished / Locrian ♮2 | 1 2 ♭3 4 ♭5 ♭6 ♭7 | düster, jazzig
altered | Alteriert | Altered / Super Locrian | 1 ♭2 ♭3 ♭4 ♭5 ♭6 ♭7 | schräg, angespannt`],
  ['Aus Harmonisch Dur', `
harmonicMajor | Harmonisch Dur | Harmonic Major | 1 2 3 4 5 ♭6 7 | hell mit Schatten
dorianFlat5 | Dorisch ♭5 | Dorian ♭5 | 1 2 ♭3 4 ♭5 6 ♭7 | nachdenklich, unruhig
phrygianFlat4 | Phrygisch ♭4 | Phrygian ♭4 | 1 ♭2 ♭3 ♭4 5 ♭6 ♭7 | düster, verwirrend
lydianFlat3 | Lydisch ♭3 | Lydian ♭3 / Lydian Diminished | 1 2 ♭3 ♯4 5 6 7 | geheimnisvoll, filmisch
mixolydianFlat2 | Mixolydisch ♭2 | Mixolydian ♭2 | 1 ♭2 3 4 5 6 ♭7 | feurig, orientalisch
lydianAugmentedSharp2 | Lydisch übermäßig ♯2 | Lydian Augmented ♯2 | 1 ♯2 3 ♯4 ♯5 6 7 | grell, unwirklich
locrianDouble7 | Lokrisch ♭♭7 | Locrian ♭♭7 | 1 ♭2 ♭3 4 ♭5 ♭6 ♭♭7 | bedrückend`],
  ['Aus Doppelharmonisch Dur', `
doubleHarmonic | Doppelharmonisch Dur (Byzantinisch) | Double Harmonic / Byzantine | 1 ♭2 3 4 5 ♭6 7 | prächtig, orientalisch
lydianSharp2Sharp6 | Lydisch ♯2 ♯6 | Lydian ♯2 ♯6 | 1 ♯2 3 ♯4 5 ♯6 7 | schillernd, fremd
ultraphrygian | Ultraphrygisch | Ultraphrygian | 1 ♭2 ♭3 ♭4 5 ♭6 ♭♭7 | finster
hungarianMinor | Ungarisch Moll | Hungarian Minor | 1 2 ♭3 ♯4 5 ♭6 7 | dunkel, leidenschaftlich
oriental | Orientalisch | Oriental | 1 ♭2 3 4 ♭5 6 ♭7 | schlangenhaft, geheimnisvoll
ionianSharp2Sharp5 | Ionisch ♯2 ♯5 | Ionian ♯2 ♯5 | 1 ♯2 3 4 ♯5 6 7 | grell, überraschend
locrianDouble3Double7 | Lokrisch ♭♭3 ♭♭7 | Locrian ♭♭3 ♭♭7 | 1 ♭2 ♭♭3 4 ♭5 ♭6 ♭♭7 | sehr fremd, dunkel`],
  ['Aus aller Welt', `
hungarianMajor | Ungarisch Dur | Hungarian Major | 1 ♯2 3 ♯4 5 6 ♭7 | feurig, tänzerisch
neapolitanMinor | Neapolitanisch Moll | Neapolitan Minor | 1 ♭2 ♭3 4 5 ♭6 7 | dramatisch, opernhaft
neapolitanMajor | Neapolitanisch Dur | Neapolitan Major | 1 ♭2 ♭3 4 5 6 7 | edel, dunkel
persian | Persisch | Persian | 1 ♭2 3 4 ♭5 ♭6 7 | orientalisch, angespannt
arabian | Arabisch (Lokrisch Dur) | Major Locrian / Arabian | 1 2 3 4 ♭5 ♭6 ♭7 | nach Wüste, unruhig
flamenco | Flamenco | Flamenco / Spanish Gypsy | 1 ♭2 ♭3 3 4 5 ♭6 7 | feurig, stolz
spanish8 | Spanisch (acht Töne) | Spanish Eight-Tone | 1 ♭2 ♭3 3 4 ♭5 ♭6 ♭7 | spanisch, leidenschaftlich
algerian | Algerisch | Algerian | 1 2 ♭3 4 ♯4 5 ♭6 7 | nach Basar, geheimnisvoll
istrian | Istrisch | Istrian | 1 ♭2 ♭3 ♭4 ♭5 5 | archaisch, eng
purvi | Purvi | Purvi Thaat | 1 ♭2 3 ♯4 5 ♭6 7 | indisch, ernst
marva | Marva | Marva Thaat | 1 ♭2 3 ♯4 5 6 7 | indisch, sehnsüchtig
todi | Todi | Todi Thaat | 1 ♭2 ♭3 ♯4 5 ♭6 7 | indisch, tief traurig
enigmatic | Enigmatisch | Enigmatic | 1 ♭2 3 ♯4 ♯5 ♯6 7 | rätselhaft
prometheus | Prometheus | Prometheus | 1 2 3 ♯4 6 ♭7 | mystisch, schwebend
leadingWholeTone | Ganzton mit Leitton | Leading Whole Tone | 1 2 3 ♯4 ♯5 ♯6 7 | schwebend, unwirklich`],
  ['Jazz und Bebop', `
bebopDominant | Bebop Dominant | Bebop Dominant | 1 2 3 4 5 6 ♭7 7 | swingend
bebopMajor | Bebop Dur | Bebop Major | 1 2 3 4 5 ♯5 6 7 | swingend, fröhlich
bebopDorian | Bebop Dorisch | Bebop Dorian | 1 2 ♭3 3 4 5 6 ♭7 | swingend, cool
bebopMelodic | Bebop Melodisch Moll | Bebop Melodic Minor | 1 2 ♭3 4 5 ♯5 6 7 | swingend, elegant
bebopHarmonic | Bebop Harmonisch Moll | Bebop Harmonic Minor | 1 2 ♭3 4 5 ♭6 ♭7 7 | swingend, dramatisch
blues7 | Blues mit großer Septime | Seven-Note Blues | 1 ♭3 4 ♭5 5 ♭7 7 | bluesig, jazzig`],
  ['Symmetrische Tonleitern', `
wholeTone | Ganztonleiter | Whole Tone | 1 2 3 ♯4 ♯5 ♭7 | wie im Traum
halfWhole | Halbton-Ganzton | Half-Whole Diminished | 1 ♭2 ♭3 3 ♯4 5 6 ♭7 | nervös, jazzig
wholeHalf | Ganzton-Halbton | Whole-Half Diminished | 1 2 ♭3 4 ♭5 ♭6 6 7 | gruselig, dramatisch
augmented | Übermäßig | Augmented | 1 ♭3 3 5 ♭6 7 | glitzernd, seltsam
tritone | Tritonus-Tonleiter | Tritone Scale | 1 ♭2 3 ♭5 5 ♭7 | bissig, schräg
messiaen3 | Messiaen 3 | Messiaen Mode 3 | 1 2 ♭3 3 ♯4 5 ♭6 ♭7 7 | farbig, modern
messiaen4 | Messiaen 4 | Messiaen Mode 4 | 1 ♭2 2 4 ♯4 5 ♭6 7 | kantig, modern
messiaen5 | Messiaen 5 | Messiaen Mode 5 | 1 ♭2 4 ♯4 5 7 | leer, bedrohlich
messiaen6 | Messiaen 6 | Messiaen Mode 6 | 1 2 3 4 ♯4 ♯5 ♯6 7 | schimmernd, modern
messiaen7 | Messiaen 7 | Messiaen Mode 7 | 1 ♭2 2 ♭3 4 ♯4 5 ♭6 6 7 | dicht, modern
chromatic | Chromatisch (alle Töne) | Chromatic | 1 ♭2 2 ♭3 3 4 ♭5 5 ♭6 6 ♭7 7 | alle zwölf Töne, gut zum Üben`],
];

export interface LearnEntry { id: string; name: string; english: string; intervals: string; mood: string }
export const LEARN_GROUPS: { name: string; scales: LearnEntry[] }[] = GROUPS.map(([name, text]) => ({
  name,
  scales: text.trim().split('\n').map((line) => {
    const [id, n, english, intervals, mood] = line.split('|').map((x) => x.trim());
    return { id, name: n, english, intervals, mood };
  }),
}));
