/** Musikrichtungen für „Learn“: Name | Tonleitern, die passendste zuerst | Tipp. */
const TEXT: [string, string][] = [
  ['Metal', `
Doom Metal | minorPentatonic blues phrygian minor harmonicMinor locrian | Langsam und tief spielen, Töne lange stehen lassen
Düster und okkult (satanisch) | phrygian locrian harmonicMinor tritone hungarianMinor phrygianDominant doubleHarmonic neapolitanMinor wholeHalf ultraphrygian | Den Hauptton und den Ton sechs Bünde höher abwechseln, das klingt unheimlich
Black Metal | minor harmonicMinor phrygian hungarianMinor wholeHalf locrian chromatic | Schnell auf einer Saite anschlagen, kalte Moll-Akkorde darunter
Death Metal | phrygian locrian chromatic wholeHalf harmonicMinor phrygianDominant | Viele Schritte von nur einem Bund
Thrash Metal | phrygian minorPentatonic minor blues locrian harmonicMinor chromatic | Schnell, mit der leeren tiefen Saite dazwischen
Heavy Metal | minorPentatonic minor harmonicMinor dorian blues phrygian | Kraftvolle Riffs, singende Solos
Neoklassischer Metal | harmonicMinor phrygianDominant minor wholeHalf melodicMinor | Schnelle Läufe wie in der Klassik
Progressive Metal | dorian lydian phrygianDominant melodicMinor lydianDominant harmonicMinor wholeTone altered | Ungewohnte Farben mischen
Stoner und Sludge | minorPentatonic blues dorian mixolydian phrygianDominant | Schwer, verzerrt und groovig
Gothic | minor harmonicMinor phrygian neapolitanMinor dorian | Langsame, traurige Melodien`],
  ['Rock', `
Psychedelic Rock | mixolydian dorian minorPentatonic phrygianDominant lydian doubleHarmonic hirajoshi | Über einem liegenden tiefen Ton frei spielen
Classic Rock | minorPentatonic majorPentatonic blues mixolydian dorian major | Moll- und Dur-Pentatonik mischen
Hard Rock | minorPentatonic blues mixolydian minor dorian | Kurze Riffs mit Pausen
Grunge | minorPentatonic minor dorian mixolydian blues phrygian | Leise und laut abwechseln
Punk | major minorPentatonic majorPentatonic mixolydian minor | Einfach und schnell
Indie und Alternative | major majorPentatonic mixolydian dorian minor lydian | Helle Melodien, leere Saiten mitklingen lassen
Post-Rock und Shoegaze | lydian major dorian minor majorPentatonic | Wenige Töne, viel Hall
Surf Rock | harmonicMinor doubleHarmonic minor phrygianDominant minorPentatonic | Schnell auf einer Saite anschlagen, viel Hall
Rockabilly | majorBlues majorPentatonic mixolydian blues | Hüpfend und fröhlich`],
  ['Blues, Soul und Jazz', `
Blues | blues minorPentatonic majorBlues mixolydian dorian majorPentatonic | Töne ziehen und Pausen lassen
Funk | dorian mixolydian minorPentatonic dominantPentatonic blues | Kurze Töne, der Rhythmus ist wichtiger
Soul und R&B | majorPentatonic minorPentatonic dorian mixolydian blues major | Weich spielen und Platz für die Stimme lassen
Jazz | dorian mixolydian major bebopDominant melodicMinor lydianDominant altered halfWhole wholeTone bebopMajor | Zu jedem Akkord eine eigene Tonleiter
Bossa Nova und Latin | major dorian mixolydian lydian harmonicMinor melodicMinor | Sanft und ein wenig versetzt spielen`],
  ['Pop, Folk und mehr', `
Pop | major majorPentatonic minor minorPentatonic mixolydian | Kurze Melodien, die man mitsingen kann
Folk und Singer-Songwriter | major majorPentatonic dorian mixolydian minor | Mit offenen Akkorden kombinieren
Irisch und keltisch | mixolydian dorian major majorPentatonic ritsusen minor | Tänzerisch und fließend
Country | majorPentatonic majorBlues major mixolydian | Töne von unten in den richtigen Ton ziehen
Reggae | minorPentatonic majorPentatonic major minor dorian | Viel Luft zwischen den Tönen
Hip-Hop und Trap | minor harmonicMinor phrygian minorPentatonic hirajoshi | Eine kurze dunkle Melodie wiederholen
Ambient | lydian majorPentatonic major dorian wholeTone | Einzelne Töne lange ausklingen lassen
Filmmusik | minor lydian harmonicMinor lydianFlat3 wholeTone wholeHalf | Lydisch für Staunen, Harmonisch Moll für Drama`],
  ['Aus aller Welt', `
Flamenco | phrygianDominant phrygian flamenco harmonicMinor spanish8 | Vom vierten Ton in Schritten nach unten zum Hauptton
Orientalisch | phrygianDominant doubleHarmonic hungarianMinor persian arabian algerian | Den großen Schritt in der Mitte betonen
Klezmer und Balkan | phrygianDominant dorianSharp4 hungarianMinor harmonicMinor hungarianMajor | Schluchzende Verzierungen, tanzender Rhythmus
Japanisch | hirajoshi inScale inSen iwato kumoi ritsusen ryukyu | Sparsam spielen, Stille gehört dazu
Indisch angehaucht | mixolydian purvi marva todi phrygianDominant doubleHarmonic | Über einem durchgehenden Grundton spielen`],
];

export interface Genre { id: string; name: string; group: string; scales: string[]; tip: string }
export const GENRES: Genre[] = TEXT.flatMap(([group, text]) => text.trim().split('\n').map((line) => {
  const [name, scales, tip] = line.split('|').map((x) => x.trim());
  return { id: name, name, group, scales: scales.split(' '), tip };
}));
