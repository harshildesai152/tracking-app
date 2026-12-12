import { MAP_ATTRIBUTION, OSM_ATTRIBUTION, WEATHER_ATTRIBUTION } from '@tracking/providers';
import { Linking } from 'react-native';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, T } from '../../components/ui';

const SOURCES: Array<{ title: string; detail: string; url: string }> = [
  { title: 'Maps', detail: MAP_ATTRIBUTION, url: 'https://openfreemap.org' },
  { title: 'Map data', detail: OSM_ATTRIBUTION, url: 'https://www.openstreetmap.org/copyright' },
  { title: 'Routing', detail: 'Valhalla on the free FOSSGIS server, data © OpenStreetMap contributors', url: 'https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/' },
  { title: 'Report a map error', detail: 'Fix or report wrong roads and paths in OpenStreetMap', url: 'https://www.openstreetmap.org/fixthemap' },
  { title: 'Routing with your own key', detail: 'openrouteservice, when you add a key', url: 'https://openrouteservice.org' },
  { title: 'Place search and names', detail: 'Photon, data from OpenStreetMap', url: 'https://photon.komoot.io' },
  { title: 'Weather', detail: WEATHER_ATTRIBUTION, url: 'https://open-meteo.com' },
];

export default function LegalScreen() {
  return (
    <Screen title="Licences and data sources">
      <T tone="muted">Tracking App is built on open data and free services. Each map layer also shows its own credit on the map.</T>
      <SettingsGroup>
        {SOURCES.map((s) => (
          <ListRow key={s.title} icon="open-in-new" title={s.title} subtitle={s.detail} onPress={() => Linking.openURL(s.url)} />
        ))}
      </SettingsGroup>
    </Screen>
  );
}
