import { spacing } from '@tracking/ui-tokens';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Card, T } from '../../components/ui';

const CHANGES: Array<{ title: string; items: string[] }> = [
  {
    title: 'Group ride fixes',
    items: [
      'The group button on the map shows its icon again while you are in a group, with a small badge for how many riders are in it',
      'A rider who is standing still no longer gets a line drawn from GPS drift; their line starts once they really move',
    ],
  },
  {
    title: 'Profile map fix',
    items: [
      'With Fitness or Travel only, the map on your profile now zooms in so your recorded lines show, not just a dot',
      'When your activities are far apart, the map shows the area of your latest one',
    ],
  },
  {
    title: 'Auto recording fix',
    items: [
      'A small start circle, such as 10 m, no longer misses you when phone GPS places you a little away from the point',
      'GPS drift while you stay at the start point no longer starts a recording by mistake',
      'If you were already a short way from the start point when the time window opened, moving off within 500 m of it now starts the recording',
    ],
  },
  {
    title: 'Group rides (part 6)',
    items: [
      'With a privacy zone set, the group does not see you while you are inside it, for example at home. Sharing starts again once you leave it',
      'You can turn this off on the group page with "Hide me in my privacy zone"',
      'A rider heard from a phone close by, with no internet, shows as "Close by" in the member list instead of "Offline"',
    ],
  },
  {
    title: 'Group rides (part 5)',
    items: [
      'Sharing keeps going with the screen off while you record',
      'The recording notification shows your group, such as "Group: 4 riders · farthest Priya 1.2 km"',
      'Battery under 15%: your position goes out every 10 seconds to save power, and the group page says so',
      'Alerts about riders: when one stops for 3 minutes, leaves the route you follow or is not heard for 2 minutes. Turn them off on the group page',
    ],
  },
  {
    title: 'Group rides (part 4)',
    items: [
      'Phones close by pass positions on, so a rider 2 phones away still shows up without internet',
      'A rider with no signal still reaches the whole group when another rider close by has internet',
      'Riders far away reach phones close by the same way, through the rider who has internet',
    ],
  },
  {
    title: 'Group rides (part 3)',
    items: [
      'Phones close by: riders within about 100 m pass positions straight to each other over Bluetooth and Wi-Fi, with no internet',
      'Turn it on in the group page with "Phones close by". Android asks for the Nearby devices permission the first time',
      'Positions between phones close by are encrypted with the group code, so other phones cannot read them',
    ],
  },
  {
    title: 'Group rides (part 2)',
    items: [
      'While you record in a group, your position goes to the others about every 3 seconds',
      'The other riders show on the Record map as coloured circles with their first letter, with the line they rode',
      'A rider fades when nothing was heard from them for a while. Tap a rider to see how far away they are and when they were last seen',
      'The group page shows each rider’s distance and last seen time',
      'With no signal, your newest position and route are sent when the signal is back',
      'A rider who is removed or whose group ended now gets the right message',
    ],
  },
  {
    title: 'Group rides (part 1)',
    items: [
      'A new group button on the Record map starts a group ride or joins one with an 8 letter code',
      'Share or copy the code. Up to 8 people per group, and friends can join to only watch',
      'The leader can stop new people joining, remove someone, or end the ride for everyone',
      'Group rides ask for your consent first. You can turn them off or withdraw consent in Visibility and privacy',
      'Recording on your own works exactly as before',
    ],
  },
  {
    title: 'A simpler, cleaner app (part 3)',
    items: [
      'Settings pages have shorter text, with the longer explanations behind (i) at the top: auto recording, body and calories, map keys, offline map preferences, privacy zone, recording and GPS, and route planning',
      'Wind and weather, offline maps, GPX, music and sharing pages have shorter notes too, with the rest behind (i)',
      'Map, weather and route credits stay visible, as their licences ask',
      'A new app logo: a trail over two peaks with the sun, on a green background',
      'Analytics: the fitness explanation, chart hints and section lines are behind (i) or gone',
      'Every settings group note is behind an (i) next to its title, and long switch subtitles are one line',
      'Shorter text on map layers, route notes, auto recording points, gear, collections, compare routes, licences, voice, music, SOS and share location',
    ],
  },
  {
    title: 'A simpler, cleaner app (part 2)',
    items: [
      'Saved: search opens from the search icon at the top, and empty pages have shorter text',
      'Daily plan: how streaks, steps and the calendar work is behind (i), and the battery tip is in the reminder (i)',
      'Analytics: the fitness and fatigue explanation is behind (i)',
      'You: a smaller header with your photo, name and sport in one row',
      'Activity page: three main numbers on top, with More stats for climb, steps and calories. Notes on moving time, calories and elevation are behind (i)',
    ],
  },
  {
    title: 'A simpler, cleaner app (part 1)',
    items: [
      'The bottom bar has 5 tabs: Discover, Plan, Record, Saved and You. Progress is a card at the top of You and opens the same page',
      'Longer explanations now sit behind a small (i) icon, so screens stay tidy',
      'Discover: SOS is a small red icon at the top, and the trail type is one filter icon',
      'Record: one button shows what you are tracking and opens the list of types',
      'Plan: the route type is one button, Undo and Another loop are in the ⋮ menu, and Surface and Way types open from Route details',
    ],
  },
  {
    title: 'Cleaner map options',
    items: [
      'The options sheet on the record map has a new look: line colour on top, then a short list with coloured icons',
      'Line colour shows once, and Saved routes and Plan a route are no longer in this sheet. Both stay in the bottom bar',
    ],
  },
  {
    title: 'Tidier Statistics and Settings',
    items: [
      'Statistics shows Records and Activities as two tabs, so you switch between them instead of scrolling',
      'Body, steps and calories is now inside Profile information in Settings',
      'The Timeline row is gone from Settings, since the timeline is on the Profile page',
    ],
  },
  {
    title: 'Profile follows the app mode',
    items: [
      'Photos on Profile show only the app mode\'s activities: Fitness photos in Fitness, Travel photos in Travel, all in Both',
      'The Overview map, Saved routes and Routes completed counts follow the app mode too',
    ],
  },
  {
    title: 'Simpler step reminder',
    items: [
      'The Send a test reminder now button is gone from the step goal and reminder sheet',
      'The daily reminder itself works as before',
    ],
  },
  {
    title: 'App mode moved to Settings',
    items: [
      'Fitness, Travel or Both is now set at the top of Settings, to keep the Profile page simpler',
      'It works the same as before across the whole app',
    ],
  },
  {
    title: 'Replay shows the whole track',
    items: [
      'The replay map always draws the full line from A to B. When the road match covered only part of a walk, only that part showed before',
      'A road match that leaves out part of the recording is no longer used, and the line stays as recorded',
      'While replaying, the part you have covered is bold and the rest is lighter but still clear',
      'The time under the title is moving time, and the Time box shows the total time including stops',
    ],
  },
  {
    title: 'App mode: Fitness or Travel',
    items: [
      'Set it once: Fitness, Travel or Both',
      'Fitness is walking, running, hiking, trekking and every kind of cycling. Travel is car, two-wheeler and train or bus',
      'The whole app follows it: recording and planning offer only that mode\'s types, and Saved, Progress, Route history, Timeline, Statistics and Profile show only those activities',
      'While recording, Change activity type still offers every type, so a wrong pick can always be fixed',
      'Travel keeps your trips apart, so Route history shows only them, ready to navigate the same way again',
      'Both shows everything together, as before',
    ],
  },
  {
    title: 'A richer Analytics page',
    items: [
      'A bigger summary at the top with a trend line, activities, active days and your day streak',
      'A row of highlights: your top sport, biggest weekday, usual time of day and streak',
      'This week against last week as bars you can compare at a glance',
      'Charts grouped into This week, Fitness, Trends, Your habits and Bests, each with its own colour',
      'Your bests show as cards; tap one to open that activity',
    ],
  },
  {
    title: 'Fixes from a full check of the app',
    items: [
      'Steps are no longer counted twice if the app restarts during a recording',
      'With Other music app chosen, the music bar again appears by itself when another app starts playing',
    ],
  },
  {
    title: 'Daily plan is now a step goal',
    items: [
      'Progress, Daily plan: set how many steps you want each day, such as 8,000',
      "All the steps your phone counts during the day go towards it, from the phone's own step counter. Allow physical activity access when the page asks",
      'Steps from the walks, hikes, treks and runs you record count too, live while you record, without being counted twice',
      'A day counts for your streak only when it reaches the goal. A day that ends under it breaks the streak; today stays open until midnight',
      'An older time or distance plan was turned into about the same number of steps. Challenges are gone',
    ],
  },
  {
    title: 'Change the activity type',
    items: [
      'While recording: the ... button, Change activity type. Nothing recorded so far is lost',
      'On a saved activity: its menu, Change activity type. Calories, pace and the line are worked out again',
      'New type: Train or bus',
      'If the speed doesn\'t fit the type, like walking at train speed, the app says so and offers a better one, with a notification when the app is closed',
      'No calories for walking or cycling at speeds nobody reaches on foot or by bike',
    ],
  },
  {
    title: 'Cleaner lines on trains and in cars',
    items: [
      'A short break in GPS at a steady speed is drawn solid. Dashes now only mark a real GPS gap',
      'An old position the phone hands over late no longer draws a line back and across again',
    ],
  },
  {
    title: 'Share your activity as a picture',
    items: [
      'After a recording, pick from 10 card styles: a map card, a colour card, and see-through cards that sit on top of a photo in a story',
      'Share to Instagram or Facebook, save to your Pictures, copy a short text, or send it any other way',
      'Customize changes the numbers shown, the line colour, the text colour, and whether the name shows',
      'Also on any activity: open its menu and choose Share a picture card',
    ],
  },
  {
    title: 'Auto recording',
    items: [
      'Settings, Auto recording: set trips like office to home with a start point, an end point and a time window, daily or on chosen days',
      'Inside the window it starts recording the moment you set off and stops at the end point, with no taps',
      'Or set only a start point, or no points at all, and stop it yourself or after standing still',
      'Trips shorter than 200 m are not kept. Recording by hand works as before',
    ],
  },
  {
    title: 'Installs again',
    items: ['The app no longer asks for notification access, so Google Play Protect lets it install'],
  },
  {
    title: 'Music while you move',
    items: [
      'Save songs in the app from your phone or from a link to an audio file, and play them offline as a list',
      'A music bar with play, pause, previous, next and a time line shows on every page while music is on, and the lock screen has the buttons too',
      'Or control Spotify, YouTube Music or another player from the app with play, pause, next and previous, like headset buttons. The song name from other apps doesn\'t show',
      'Settings, Music player turns the bar on or off and sets whether to ask each time',
    ],
  },
  {
    title: 'A simpler activity page',
    items: [
      'Overview, Height and Speed now each show only their own part, so numbers no longer repeat down the page',
      'Start and finish places sit in one small card, and the extra numbers are in one short list',
      'Matching the line to roads moved to the menu at the top right',
      'The map zooms to your whole track, and if the map cannot load it still draws the track',
    ],
  },
  {
    title: 'Steps, calories and calmer pages',
    items: [
      "Walks, hikes, treks and runs count your steps with the phone's own step sensor, and show them live and on the activity",
      'Calories burned are worked out from your speed, climbing and weight. Add your weight in Settings, Body, steps and calories, for your own number',
      'Pages show only the buttons you use most. Everything else is in the menu at the top right, or in the ⋯ button while recording',
      'Route, plan, saved, history, timeline, daily plan, stops, places, gear, collections and profile pages are tidier',
    ],
  },
  {
    title: 'Rounds of a loop, tidier stats and one Filter button',
    items: [
      'Walk the same loop again and again, and the activity shows how many rounds you did and about how long each one was',
      'The replay map shows which round you are on as it plays',
      'All stats on an activity are grouped into distance and time, pace, height and more, with short notes where they help',
      'When uphill shows 0 m, a note explains that small height changes are within GPS error',
      'Route history and Saved: sport, type and order now sit inside one Filter and sort button',
    ],
  },
  {
    title: 'A cleaner top of Analytics',
    items: [
      'The headline card now fills its space, and its text fits on small phones',
      'Tiles show a trend line only when there is enough to draw, and no repeated notes',
      'The This week note now reads right when last week was all driving or motorbike rides',
      'Fitness and fatigue says Getting started until you have a few weeks of activities, and its three numbers sit in one row',
      'Bar chart labels no longer get cut off',
    ],
  },
  {
    title: 'Trail notes and a fitness trend',
    items: [
      'Trail notes on saved routes: mark water, campsites, shelters, hazards, viewpoints and food on the map',
      'While you navigate, the next note shows on screen and is read out about 200 m before you reach it',
      'Add a trail note at your position while navigating a saved route, and notes go with Export GPX',
      'Analytics: fitness, fatigue and form from your effort, with a plain-words read on how rested you are',
      'Analytics: this week against last week, and effort points on each activity',
    ],
  },
  {
    title: 'Reminder calendar, richer Analytics and a date filter',
    items: [
      'Daily plan: a month calendar where you tap a day to add or skip a reminder for just that day',
      "Add the reminder to your phone's calendar app as a repeating event with an alert",
      'Analytics: a headline card, small trend lines on each tile, average lines, this period against the one before, time of day and distance bands',
      'Statistics: filter by This week, This month, Last 30 or 90 days, This year, Last year, All time, or pick your own dates on a calendar',
      'Statistics now lists the activities in the chosen period with their records',
    ],
  },
  {
    title: 'Simpler Progress pages and a dependable reminder',
    items: [
      'Daily plan: plan and reminder options moved behind one button, challenges in their own list',
      'Analytics: period and sport behind one Filter button',
      'The reminder now comes on the minute when Android allows it, and shows when the next one is due',
      'Send a test reminder, and see a warning when notifications or alarms are turned off',
    ],
  },
  {
    title: 'Daily plan, streaks and analytics',
    items: [
      'Set a daily goal for time, distance or activities, and see your streak',
      'A daily reminder at the time and days you pick',
      'Challenges such as walking every day for 7 or 30 days',
      'Clearer direction arrows: small white badges with an arrow, in the line colour, that keep their size at every zoom',
      'New Progress tab in the bottom bar with Daily plan and Analytics',
      'Analytics page with weekly and monthly charts, time by sport, when you start, your biggest weekday and a 20-week calendar',
    ],
  },
  {
    title: 'Detailed tracks and real stats',
    items: [
      'Small turns and curves are kept while you move',
      'Direction arrows inside every track and route line',
      'Match a recording to roads, and correct heights with map data (both optional, need the internet)',
      'Full stats: moving, stopped and total time, averages with and without stops, uphill, downhill, highest and lowest point',
      'Heights shown above sea level on Android',
      'Auto-pause when you stop (Recording settings)',
    ],
  },
  { title: 'Timelines and lists', items: ['Play a whole day on the Timeline, with 1x to 8x speed and follow camera', 'Play a joined timeline part by part', 'Filter and sort Saved routes, Completed and Route history', 'Simpler Navigate panel with a three-dot menu'] },
  { title: 'Every build has its own version', items: ['The version and build number show at the bottom of Settings, so you can see the update arrived'] },
  { title: 'Earlier fixes', items: ['Joined routes save at once, each part in its own colour', 'Live timer in the notification', 'Clearer messages when a map service is busy'] },
  { title: 'Settings in one place', items: ['Tools and settings grouped in Settings', 'Home address, temperature unit, used storage, offline map preferences, troubleshooting'] },
  { title: 'History, timeline and vehicles', items: ['Car and two-wheeler tracking', 'Route history with switches, colours and joining routes', 'Timeline with times and places', 'New app logo'] },
  { title: 'Map layers and profile', items: ['National topo maps, satellite with your own key, sport routes, heatmap, wildfires', 'New profile with timeline and photos'] },
  { title: 'Fixes', items: ['Zooms to you when recording starts', 'Light theme', 'Heading arrow follows the phone', 'Less GPS drift while standing still'] },
];

export default function WhatsNewScreen() {
  return (
    <Screen title="What's new">
      {CHANGES.map((c) => (
        <Card key={c.title} style={{ gap: spacing.xs }}>
          <T v="titleMd">{c.title}</T>
          {c.items.map((i) => (
            <View key={i} style={{ flexDirection: 'row', gap: spacing.sm }}>
              <T tone="muted">•</T>
              <T tone="muted" style={{ flex: 1 }}>
                {i}
              </T>
            </View>
          ))}
        </Card>
      ))}
    </Screen>
  );
}
