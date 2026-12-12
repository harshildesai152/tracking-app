#!/usr/bin/env bash
# Asks each free map source for one tile and prints the answer, so a changed address shows up in CI.
# Sources that need a user's own key are not checked here.
set -u
ua="TrackingApp/0.1 (open-source outdoor navigation app)"
fail=0
check() {
  local name="$1" url="$2"
  local out
  out=$(curl -s -o /dev/null -A "$ua" -w '%{http_code} %{content_type}' --max-time 20 "$url")
  echo "$name: $out"
  case "$out" in 200\ image/*) ;; *) fail=1 ;; esac
}
check swisstopo  "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/12/2137/1445.jpeg"
check ign        "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=12&TILEROW=1458&TILECOL=2126&FORMAT=image/png"
check usgs       "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/12/1583/687"
check kartverket "https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/12/1180/2108.png"
check dtk        "https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/12/1432/2174.png"
exit $fail
