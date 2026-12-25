// The few words the public pages add themselves, in each language the owner can choose in the settings.
// The names of the languages are LANGUAGES in public/admin/model.js. A test checks that none has a word missing.

const en = {
  skip: 'Skip to content', menu: 'Main', contact: 'Contact', all: 'See all articles', none: 'There are no articles yet.',
  play: 'Play video', loads: 'Loads from YouTube when you press play.', picture: 'Picture {n}, full size',
  missing: 'Page not found', home: 'Go to the home page'
};

export const WORDS = {
  en,
  'en-US': en,
  cs: {
    skip: 'Přejít k obsahu', menu: 'Hlavní', contact: 'Kontakt', all: 'Zobrazit všechny články', none: 'Zatím tu nejsou žádné články.',
    play: 'Přehrát video', loads: 'Po spuštění se načte z YouTube.', picture: 'Obrázek {n}, plná velikost',
    missing: 'Stránka nenalezena', home: 'Přejít na úvodní stránku'
  },
  da: {
    skip: 'Gå til indhold', menu: 'Hovedmenu', contact: 'Kontakt', all: 'Se alle artikler', none: 'Der er ingen artikler endnu.',
    play: 'Afspil video', loads: 'Hentes fra YouTube, når du trykker på afspil.', picture: 'Billede {n}, fuld størrelse',
    missing: 'Siden blev ikke fundet', home: 'Gå til forsiden'
  },
  de: {
    skip: 'Zum Inhalt springen', menu: 'Hauptmenü', contact: 'Kontakt', all: 'Alle Artikel ansehen', none: 'Es gibt noch keine Artikel.',
    play: 'Video abspielen', loads: 'Wird beim Abspielen von YouTube geladen.', picture: 'Bild {n}, volle Größe',
    missing: 'Seite nicht gefunden', home: 'Zur Startseite'
  },
  el: {
    skip: 'Μετάβαση στο περιεχόμενο', menu: 'Κύριο μενού', contact: 'Επικοινωνία', all: 'Δείτε όλα τα άρθρα', none: 'Δεν υπάρχουν ακόμη άρθρα.',
    play: 'Αναπαραγωγή βίντεο', loads: 'Φορτώνεται από το YouTube όταν πατήσετε αναπαραγωγή.', picture: 'Εικόνα {n}, πλήρες μέγεθος',
    missing: 'Η σελίδα δεν βρέθηκε', home: 'Μετάβαση στην αρχική σελίδα'
  },
  es: {
    skip: 'Ir al contenido', menu: 'Menú principal', contact: 'Contacto', all: 'Ver todos los artículos', none: 'Todavía no hay artículos.',
    play: 'Reproducir vídeo', loads: 'Se carga desde YouTube al reproducirlo.', picture: 'Imagen {n}, tamaño completo',
    missing: 'Página no encontrada', home: 'Ir a la página de inicio'
  },
  fi: {
    skip: 'Siirry sisältöön', menu: 'Päävalikko', contact: 'Yhteystiedot', all: 'Katso kaikki artikkelit', none: 'Artikkeleita ei ole vielä.',
    play: 'Toista video', loads: 'Ladataan YouTubesta, kun toistat videon.', picture: 'Kuva {n}, täysikokoinen',
    missing: 'Sivua ei löytynyt', home: 'Siirry etusivulle'
  },
  fr: {
    skip: 'Aller au contenu', menu: 'Menu principal', contact: 'Contact', all: 'Voir tous les articles', none: 'Il n’y a pas encore d’articles.',
    play: 'Lire la vidéo', loads: 'Chargée depuis YouTube au moment de la lecture.', picture: 'Image {n}, taille réelle',
    missing: 'Page introuvable', home: 'Aller à la page d’accueil'
  },
  hu: {
    skip: 'Ugrás a tartalomhoz', menu: 'Főmenü', contact: 'Kapcsolat', all: 'Összes cikk megtekintése', none: 'Még nincsenek cikkek.',
    play: 'Videó lejátszása', loads: 'Lejátszáskor töltődik be a YouTube-ról.', picture: '{n}. kép, teljes méret',
    missing: 'Az oldal nem található', home: 'Ugrás a kezdőlapra'
  },
  it: {
    skip: 'Vai al contenuto', menu: 'Menu principale', contact: 'Contatti', all: 'Vedi tutti gli articoli', none: 'Non ci sono ancora articoli.',
    play: 'Riproduci il video', loads: 'Si carica da YouTube quando lo riproduci.', picture: 'Immagine {n}, a grandezza intera',
    missing: 'Pagina non trovata', home: 'Vai alla pagina iniziale'
  },
  nl: {
    skip: 'Naar de inhoud', menu: 'Hoofdmenu', contact: 'Contact', all: 'Alle artikelen bekijken', none: 'Er zijn nog geen artikelen.',
    play: 'Video afspelen', loads: 'Wordt van YouTube geladen als je op afspelen drukt.', picture: 'Afbeelding {n}, volledige grootte',
    missing: 'Pagina niet gevonden', home: 'Naar de startpagina'
  },
  nb: {
    skip: 'Gå til innhold', menu: 'Hovedmeny', contact: 'Kontakt', all: 'Se alle artikler', none: 'Det er ingen artikler ennå.',
    play: 'Spill av video', loads: 'Lastes fra YouTube når du trykker på spill av.', picture: 'Bilde {n}, full størrelse',
    missing: 'Fant ikke siden', home: 'Gå til forsiden'
  },
  pl: {
    skip: 'Przejdź do treści', menu: 'Menu główne', contact: 'Kontakt', all: 'Zobacz wszystkie artykuły', none: 'Nie ma jeszcze żadnych artykułów.',
    play: 'Odtwórz wideo', loads: 'Wczytuje się z YouTube po naciśnięciu odtwarzania.', picture: 'Zdjęcie {n}, pełny rozmiar',
    missing: 'Nie znaleziono strony', home: 'Przejdź do strony głównej'
  },
  'pt-BR': {
    skip: 'Ir para o conteúdo', menu: 'Menu principal', contact: 'Contato', all: 'Ver todos os artigos', none: 'Ainda não há artigos.',
    play: 'Reproduzir vídeo', loads: 'Carrega do YouTube quando você aperta o play.', picture: 'Imagem {n}, tamanho original',
    missing: 'Página não encontrada', home: 'Ir para a página inicial'
  },
  'pt-PT': {
    skip: 'Saltar para o conteúdo', menu: 'Menu principal', contact: 'Contacto', all: 'Ver todos os artigos', none: 'Ainda não há artigos.',
    play: 'Reproduzir vídeo', loads: 'É carregado do YouTube quando o reproduz.', picture: 'Imagem {n}, tamanho original',
    missing: 'Página não encontrada', home: 'Ir para a página inicial'
  },
  ro: {
    skip: 'Salt la conținut', menu: 'Meniu principal', contact: 'Contact', all: 'Vezi toate articolele', none: 'Nu există încă articole.',
    play: 'Redă videoclipul', loads: 'Se încarcă de pe YouTube când îl redai.', picture: 'Imaginea {n}, dimensiune completă',
    missing: 'Pagina nu a fost găsită', home: 'Mergi la pagina principală'
  },
  sv: {
    skip: 'Hoppa till innehållet', menu: 'Huvudmeny', contact: 'Kontakt', all: 'Se alla artiklar', none: 'Det finns inga artiklar än.',
    play: 'Spela video', loads: 'Hämtas från YouTube när du trycker på spela.', picture: 'Bild {n}, full storlek',
    missing: 'Sidan hittades inte', home: 'Gå till startsidan'
  },
  tr: {
    skip: 'İçeriğe geç', menu: 'Ana menü', contact: 'İletişim', all: 'Tüm yazıları gör', none: 'Henüz yazı yok.',
    play: 'Videoyu oynat', loads: 'Oynattığınızda YouTube’dan yüklenir.', picture: 'Resim {n}, tam boyut',
    missing: 'Sayfa bulunamadı', home: 'Ana sayfaya git'
  },
  uk: {
    skip: 'Перейти до вмісту', menu: 'Головне меню', contact: 'Контакти', all: 'Переглянути всі статті', none: 'Статей поки що немає.',
    play: 'Відтворити відео', loads: 'Завантажується з YouTube, коли ви натискаєте відтворення.', picture: 'Зображення {n}, повний розмір',
    missing: 'Сторінку не знайдено', home: 'Перейти на головну сторінку'
  }
};

const dates = {};
/** A date as people write it in this language. Making a formatter is slow, so each is made once. */
export const writeDate = (date, language) => (dates[language] ??= new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, { dateStyle: 'long', timeZone: 'UTC' })).format(new Date(date));
