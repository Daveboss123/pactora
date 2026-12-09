// Verified against the committed browser run, not the fictional walkthrough.
// See docs/ONYX_BROWSER_RESULTS.md for the complete action list.
export const onyxRealm = 'https://onyx.testnets.gno.land/r/g1035qwxaa6eywp5ecyss050e0fyneakph8h48e8/pactora';
export const closureHeight = '1713543';
export const verifiedActionCount = 14;

export const proofHighlights = [
  { title: 'Buyer shares the offer', height: '1703738', hash: 'dfdb1f199c3d8c3694d17584a8d2d2ebc08b15519555407be4e8e8f1bfa733af' },
  { title: 'Supplier accepts the order', height: '1703760', hash: '5f79987dec8905d6000a6e0e9e3d14bb83c944c7435ab2ad6c42ed336142ef7b' },
  { title: 'Buyer accepts the resolution', height: '1713457', hash: '7255dce806330cb9e7730ee742d542ad14e2b253f1782eb34f8b577f18e2a541' },
  { title: 'Buyer proposes closure', height: '1713533', hash: '29994832a0515b84e1adc7ae6a30068df07332a8105e2bbb655b2fd26254f17b' },
  { title: 'Supplier accepts closure', height: closureHeight, hash: 'a31c8383579aafe71fad124ef1979248551c4b13d5c936d9cbfc0ed814f8bd87' }
] as const;
