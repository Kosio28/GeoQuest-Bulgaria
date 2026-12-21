export type Language = 'en' | 'bg';
let language: Language = 'bg';
try { language = localStorage.getItem('geoquest-language') === 'en' ? 'en' : 'bg'; } catch { /* Optional storage. */ }
const pairs = `Skip to content|Към съдържанието
Where in Bulgaria?|Къде в България?
Five panoramas. One country. Trust your instincts.|Пет панорами. Една страна. Довери се на усета си.
Explore real places, follow the clues, and put your geography skills to the test.|Разгледай истински места, следвай следите и изпитай географските си умения.
Choose your mode|Избери режим
Light theme|Светла тема
Dark theme|Тъмна тема
Classic|Класически
No Move|Без движение
Move, look around, and zoom|Движи се, оглеждай се и приближавай
Look around and zoom from one spot|Оглеждай се и приближавай от едно място
Difficulty|Трудност
Relaxed|Спокойно
Easy|Лесно
Normal|Нормално
Hard|Трудно
Expert|Експерт
Unlimited time|Без ограничение
Play Bulgaria|Играй в България
How to play|Как се играе
Explore|Разгледай
Place your pin|Постави маркер
Chase 25,000|Преследвай 25 000
Look for signs, scenery, and familiar places.|Търси знаци, пейзажи и познати места.
Choose a location on the map. Move your pin until it feels right.|Избери място на картата. Премести маркера, докато си сигурен.
Five rounds. Up to 5,000 points each. The closer, the better.|Пет рунда. До 5 000 точки всеки. Колкото по-близо, толкова по-добре.
Account|Профил
Your account|Твоят профил
Close|Затвори
Close account|Затвори профила
Sign in to save your games and see your past scores.|Влез, за да запазваш игрите и да виждаш резултатите си.
Email|Имейл
Password|Парола
Sign in|Вход
Create account|Регистрация
Past scores|Предишни резултати
Load more|Зареди още
Sign out|Изход
My scores|Моите резултати
Loading your account…|Зареждане на профила…
Could not load your account. Close this window and try again.|Профилът не се зареди. Затвори прозореца и опитай отново.
Loading scores…|Зареждане на резултатите…
Finish a five-round game to see your first score here.|Завърши игра от пет рунда, за да видиш първия си резултат тук.
Could not load your scores.|Резултатите не се заредиха.
Retry|Опитай отново
Back to sign in|Обратно към вход
At least 8 characters|Поне 8 знака
Creating your account…|Създаване на профил…
Signing in…|Влизане…
Check your email for a confirmation link, then sign in.|Провери имейла си за връзка за потвърждение, после влез.
Could not connect. Try again.|Няма връзка. Опитай отново.
Signed out.|Излезе от профила.
Could not sign out. Check your connection and try again.|Изходът е неуспешен. Провери връзката и опитай отново.
This confirmation link has expired or is invalid. Try signing in or creating your account again.|Връзката за потвърждение е изтекла или невалидна. Опитай да влезеш или да се регистрираш отново.
Loading the game…|Зареждане на играта…
The game could not load. Check your connection and try again.|Играта не се зареди. Провери връзката и опитай отново.
Retry round|Опитай рунда отново
Retry saving|Опитай запазването отново
GUESS|ПОТВЪРДИ
Your guess|Твоят маркер
Actual location|Истинско място
Imagery:|Изображения:
Drag or use arrow keys to resize the map|Влачи или използвай стрелките за промяна на размера на картата
Expand map|Разгъни картата
Shrink map|Свий картата
Next photo|Следваща снимка
Previous photo|Предишна снимка
Step forward|Напред
Step back|Назад
Step left|Наляво
Step right|Надясно
Turn left|Завърти наляво
Turn right|Завърти надясно
Turn around|Обърни се
Nearby photo|Близка снимка
No Move · Drag to look around. Scroll to zoom.|Без движение · Влачи за оглед. Превърти за приближаване.
Drag to look around and use Street View arrows to move.|Влачи за оглед и използвай стрелките на Street View за движение.
Finding a Bulgarian Street View panorama…|Търсене на панорама от Street View в България…
Street View panorama|Панорама от Street View
Loading the guessing map…|Зареждане на картата…
Google Maps could not load. Check your connection and retry.|Google Maps не се зареди. Провери връзката си и опитай отново.
Google Maps authorization failed. Check the site configuration.|Google Maps отказа достъп. Провери настройките на сайта.
Google Maps is not configured for this build.|Google Maps не е настроен за тази версия.
Google Street View could not find a panorama. Check the connection and try again.|Street View не намери панорама. Провери връзката си и опитай отново.
Google Street View could not load this panorama. Check your connection and retry.|Street View не зареди панорамата. Провери връзката си и опитай отново.
No more Bulgarian Street View panoramas were found. Try again.|Не бяха намерени други панорами от Street View в България. Опитай отново.
The guessing map could not start. Check your connection and retry.|Картата не се зареди. Провери връзката си и опитай отново.
GAME COMPLETE|ИГРАТА ЗАВЪРШИ
Global rankings|Световна класация
Game menu|Меню на играта
The timer keeps running.|Времето продължава да тече.
Leave game|Прекрати играта
Main Menu|Главно меню
Best round|Най-добър рунд
ROUND|РУНД
RESULT|РЕЗУЛТАТ
Round|Рунд
Top three|Първите трима
pts|т.
away|разстояние
Average error:|Средно отклонение:
Total error:|Общо отклонение:
Duration:|Времетраене:
Total:|Общо:
Play Again|Играй отново
View Game Summary|Обобщение на играта
Next Round|Следващ рунд
Saving your score…|Запазване на резултата…
Score saved to your account.|Резултатът е запазен в профила ти.
Sign in before finishing your next game to save its score.|Влез преди края на следващата игра, за да запазиш резултата.
Could not save your score.|Резултатът не се запази.
Score is waiting to sync. Retry when you’re connected.|Резултатът чака синхронизация. Опитай отново, когато имаш връзка.
No guess placed|Няма поставен маркер
Time expired|Времето изтече
PERFECT SCORE!|ПЕРФЕКТЕН РЕЗУЛТАТ!
Personal best|Личен рекорд
New personal best!|Нов личен рекорд!
No completed games yet|Все още няма завършени игри
Could not load personal best|Личният рекорд не се зареди
s|сек
m|м
km|км
min|мин
Loading public username…|Зареждане на публичното име…
Could not load username. Reopen your account to retry.|Името не се зареди. Отвори профила отново.
Use 3–30 letters, numbers, spaces, hyphens or underscores.|Използвай 3–30 букви, цифри, интервали, тирета или долни черти.
Public username saved.|Публичното име е запазено.
Could not save username.|Името не се запази.
Registration failed. Check your details or try again later.|Регистрацията е неуспешна. Провери данните си или опитай по-късно.
Sign-in failed. Check your details or try again later.|Влизането е неуспешно. Провери данните си или опитай по-късно.
Map data: Natural Earth · Public domain|Картографски данни: Natural Earth · Обществено достояние
Five rounds|Пет рунда
25,000 points|25 000 точки
Real panoramas|Истински панорами
Location map|Карта за предположения
Location picker|Избор на място
Location selection map|Карта за избор на място
Street View preview|Преглед в Street View
Use arrow keys to move the map. Press Enter to place your guess at the center.|Използвай стрелките, за да преместиш картата, и натисни Enter, за да поставиш маркер в центъра.
Game round|Игрален рунд
Explore connected images|Разгледай свързаните снимки
Zoom in|Приближи
Search cities|Търси градове
Not enough Street View coverage in this city for five rounds. Choose another city or retry.|Няма достатъчно покритие на Street View в този град за пет рунда. Избери друг град или опитай отново.
Zoom out|Отдалечи`;
const bg: Record<string, string> = Object.fromEntries(pairs.split('\n').map(row => row.split('|')));
export const lang = () => language;
export const t = (text: string): string => {
  if (language === 'en') return text;
  if (bg[text]) return bg[text];
  return text;
};
const originals = new WeakMap<Node, string>();
export function translatePage(root: Node = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.parentElement?.closest('script,style,[data-dynamic],[data-en][data-bg]')) continue;
    const source = originals.get(node) ?? node.textContent!;
    originals.set(node, source);
    const key = source.trim();
    const translated = source.replace(key, t(key));
    if (node.textContent !== translated) node.textContent = translated;
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-label]')) el.setAttribute('aria-label', t(el.dataset.label!));
  for (const el of document.querySelectorAll<HTMLElement>('[data-en][data-bg]')) el.textContent = el.dataset[language]!;
  document.documentElement.lang = language;
  document.getElementById('language')!.textContent = language === 'bg' ? 'EN' : 'BG';
}
export function initializeLanguage() {
  translatePage();
  document.getElementById('language')!.onclick = () => {
    language = language === 'bg' ? 'en' : 'bg';
    try { localStorage.setItem('geoquest-language', language); } catch { /* Optional. */ }
    translatePage();
    window.dispatchEvent(new Event('languagechange'));
  };
}
