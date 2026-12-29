/** NASA Roman Space Telescope first images (7 Dec 2026), hotlinked from NASA's image resizer. */
export interface RomanFirstImage {
  id: string;
  title: string;
  credit: string;
  thumbUrl: string;
  largeUrl: string;
}

export const ROMAN_FIRST_IMAGES_PAGE =
  'https://science.nasa.gov/mission/roman-space-telescope/first-images/';

const BASE =
  'https://assets.science.nasa.gov/dynamicimage/assets/science/missions/rst/releases/2026/12/';

const image = (
  id: string,
  title: string,
  assetId: string,
  credit = 'NASA, STScI, Caltech/IPAC'
): RomanFirstImage => ({
  id,
  title,
  credit,
  thumbUrl: `${BASE}${assetId}.jpg?w=320&h=320&fit=clip`,
  largeUrl: `${BASE}${assetId}.jpg?w=1600&h=1600&fit=clip`,
});

export const ROMAN_FIRST_IMAGES: RomanFirstImage[] = [
  image('fornax-a', 'Ghostly Galaxy Fornax A', 'STScI-01M90ZZTSTZEH4SZN6SVCJZVN4'),
  image('orion-nebula', 'Orion Nebula', 'STScI-01M912197P56F57W76FA1F75HH'),
  image('galactic-center', 'Milky Way Core', 'STScI-01M91239P2E7R443PXVB8R7Y3H'),
  image('abell-3128', 'Abell 3128 Galaxy Cluster', 'STScI-01M8YEM6DKGDVYNZAXYC0F3DBX', 'NASA, Caltech/IPAC, STScI'),
  image('carina-nebula', 'Carina Nebula Complex', 'STScI-01M9127D0NP9VQR3GVYXKY7AYM'),
  image('lmc-core', 'Large Magellanic Cloud Core', 'STScI-01M8PRXMW5SSM5SQ6GC1D3JHFC'),
];
