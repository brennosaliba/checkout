const { criar } = require('./expedia');
const TODOS = {
  booking: require('./booking'),
  expedia: require('./expedia'),
  expediacom: criar('Expedia.com', 'expediaComUrl'),
  hotels: require('./hotels'),
  agoda: require('./agoda'),
  priceline: require('./priceline'),
  skyscanner: require('./skyscanner'),
};
// Sites ligados no .env (SITES=booking,expedia,...), na ordem em que foram escritos.
function sitesAtivos(cfg) {
  const ruins = cfg.sites.filter((s) => !TODOS[s]);
  if (ruins.length) throw new Error(`SITES no .env tem nome que não conheço: ${ruins.join(', ')}. Valem: ${Object.keys(TODOS).join(', ')}`);
  return cfg.sites.map((s) => TODOS[s]);
}
module.exports = { sitesAtivos, TODOS };
