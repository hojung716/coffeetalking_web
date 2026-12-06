/* Countries and time zones for the profile.
   COUNTRIES_ALL: every country, so each learner can find their own (the top-30 list in app.js stays on top).
   TIME_ZONES: [country, city, IANA time zone], grouped by country so "United States · New York" is easy to find.
   Anything missing is still in the "Other time zones" group, built from the browser's own list.
   Names must stay 40 characters or shorter (profiles.country). Time zone ids must be known to Postgres.
   Learners pick only a country; COUNTRY_TZ gives each country one representative time zone (countryPlaceOptions).
   Exposes window.Places = { COUNTRIES_ALL, TIME_ZONES, COUNTRY_TZ, countryTz, countryOfTz, countryPlaceOptions, parsePlace, … }. */
(function () {
  'use strict';
  const COUNTRIES_ALL = ['Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua & Barbuda', 'Argentina', 'Armenia', 'Australia', 'Austria',
    'Azerbaijan', 'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia', 'Bosnia & Herzegovina',
    'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cambodia', 'Cameroon', 'Canada', 'Cape Verde', 'Central African Republic',
    'Chad', 'Chile', 'China', 'Colombia', 'Comoros', 'Congo - Brazzaville', 'Congo - Kinshasa', 'Costa Rica', 'Côte d’Ivoire', 'Croatia', 'Cuba',
    'Cyprus', 'Czechia', 'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea',
    'Estonia', 'Eswatini', 'Ethiopia', 'Fiji', 'Finland', 'France', 'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala',
    'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary', 'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland',
    'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya', 'Kiribati', 'Kosovo', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon',
    'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macao', 'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta',
    'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique',
    'Myanmar', 'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Macedonia', 'Norway', 'Oman',
    'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Puerto Rico', 'Qatar',
    'Romania', 'Russia', 'Rwanda', 'Samoa', 'San Marino', 'São Tomé & Príncipe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone',
    'Singapore', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka',
    'St. Kitts & Nevis', 'St. Lucia', 'St. Vincent & Grenadines', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan',
    'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tonga', 'Trinidad & Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu', 'Uganda', 'Ukraine',
    'United Arab Emirates', 'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam', 'Yemen',
    'Zambia', 'Zimbabwe'];

  const TIME_ZONES = [
    ['Afghanistan', 'Kabul', 'Asia/Kabul'], ['Albania', 'Tirana', 'Europe/Tirane'], ['Algeria', 'Algiers', 'Africa/Algiers'], ['Andorra', 'Andorra', 'Europe/Andorra'],
    ['Angola', 'Luanda', 'Africa/Luanda'], ['Argentina', 'Buenos Aires', 'America/Argentina/Buenos_Aires'], ['Armenia', 'Yerevan', 'Asia/Yerevan'],
    ['Australia', 'Sydney', 'Australia/Sydney'], ['Australia', 'Melbourne', 'Australia/Melbourne'], ['Australia', 'Brisbane', 'Australia/Brisbane'],
    ['Australia', 'Adelaide', 'Australia/Adelaide'], ['Australia', 'Perth', 'Australia/Perth'], ['Australia', 'Darwin', 'Australia/Darwin'], ['Australia', 'Hobart', 'Australia/Hobart'],
    ['Austria', 'Vienna', 'Europe/Vienna'], ['Azerbaijan', 'Baku', 'Asia/Baku'], ['Bahamas', 'Nassau', 'America/Nassau'], ['Bahrain', 'Manama', 'Asia/Bahrain'],
    ['Bangladesh', 'Dhaka', 'Asia/Dhaka'], ['Barbados', 'Bridgetown', 'America/Barbados'], ['Belarus', 'Minsk', 'Europe/Minsk'], ['Belgium', 'Brussels', 'Europe/Brussels'],
    ['Belize', 'Belize City', 'America/Belize'], ['Bhutan', 'Thimphu', 'Asia/Thimphu'], ['Bolivia', 'La Paz', 'America/La_Paz'], ['Bosnia & Herzegovina', 'Sarajevo', 'Europe/Sarajevo'],
    ['Botswana', 'Gaborone', 'Africa/Gaborone'],
    ['Brazil', 'São Paulo · Rio · Brasília', 'America/Sao_Paulo'], ['Brazil', 'Fortaleza · Recife', 'America/Fortaleza'], ['Brazil', 'Manaus', 'America/Manaus'], ['Brazil', 'Rio Branco', 'America/Rio_Branco'],
    ['Brunei', 'Bandar Seri Begawan', 'Asia/Brunei'], ['Bulgaria', 'Sofia', 'Europe/Sofia'], ['Cambodia', 'Phnom Penh', 'Asia/Phnom_Penh'], ['Cameroon', 'Douala · Yaoundé', 'Africa/Douala'],
    ['Canada', 'Toronto · Montréal (Eastern)', 'America/Toronto'], ['Canada', 'Winnipeg (Central)', 'America/Winnipeg'], ['Canada', 'Edmonton · Calgary (Mountain)', 'America/Edmonton'],
    ['Canada', 'Vancouver (Pacific)', 'America/Vancouver'], ['Canada', 'Halifax (Atlantic)', 'America/Halifax'], ['Canada', 'St. John’s (Newfoundland)', 'America/St_Johns'],
    ['Chile', 'Santiago', 'America/Santiago'], ['China', 'Beijing · Shanghai', 'Asia/Shanghai'], ['Colombia', 'Bogotá', 'America/Bogota'], ['Costa Rica', 'San José', 'America/Costa_Rica'],
    ['Côte d’Ivoire', 'Abidjan', 'Africa/Abidjan'], ['Croatia', 'Zagreb', 'Europe/Zagreb'], ['Cuba', 'Havana', 'America/Havana'], ['Cyprus', 'Nicosia', 'Asia/Nicosia'],
    ['Czechia', 'Prague', 'Europe/Prague'], ['Denmark', 'Copenhagen', 'Europe/Copenhagen'], ['Dominican Republic', 'Santo Domingo', 'America/Santo_Domingo'],
    ['Ecuador', 'Quito · Guayaquil', 'America/Guayaquil'], ['Egypt', 'Cairo', 'Africa/Cairo'], ['El Salvador', 'San Salvador', 'America/El_Salvador'], ['Estonia', 'Tallinn', 'Europe/Tallinn'],
    ['Ethiopia', 'Addis Ababa', 'Africa/Addis_Ababa'], ['Fiji', 'Suva', 'Pacific/Fiji'], ['Finland', 'Helsinki', 'Europe/Helsinki'], ['France', 'Paris', 'Europe/Paris'],
    ['Georgia', 'Tbilisi', 'Asia/Tbilisi'], ['Germany', 'Berlin', 'Europe/Berlin'], ['Ghana', 'Accra', 'Africa/Accra'], ['Greece', 'Athens', 'Europe/Athens'],
    ['Guatemala', 'Guatemala City', 'America/Guatemala'], ['Guyana', 'Georgetown', 'America/Guyana'], ['Haiti', 'Port-au-Prince', 'America/Port-au-Prince'],
    ['Honduras', 'Tegucigalpa', 'America/Tegucigalpa'], ['Hong Kong', 'Hong Kong', 'Asia/Hong_Kong'], ['Hungary', 'Budapest', 'Europe/Budapest'], ['Iceland', 'Reykjavík', 'Atlantic/Reykjavik'],
    ['India', 'All of India', 'Asia/Kolkata'],
    ['Indonesia', 'Jakarta (West)', 'Asia/Jakarta'], ['Indonesia', 'Bali · Makassar (Central)', 'Asia/Makassar'], ['Indonesia', 'Jayapura (East)', 'Asia/Jayapura'],
    ['Iran', 'Tehran', 'Asia/Tehran'], ['Iraq', 'Baghdad', 'Asia/Baghdad'], ['Ireland', 'Dublin', 'Europe/Dublin'], ['Israel', 'Jerusalem · Tel Aviv', 'Asia/Jerusalem'],
    ['Italy', 'Rome', 'Europe/Rome'], ['Jamaica', 'Kingston', 'America/Jamaica'], ['Japan', 'Tokyo', 'Asia/Tokyo'], ['Jordan', 'Amman', 'Asia/Amman'],
    ['Kazakhstan', 'Almaty · Astana', 'Asia/Almaty'], ['Kenya', 'Nairobi', 'Africa/Nairobi'], ['Kuwait', 'Kuwait City', 'Asia/Kuwait'], ['Kyrgyzstan', 'Bishkek', 'Asia/Bishkek'],
    ['Laos', 'Vientiane', 'Asia/Vientiane'], ['Latvia', 'Riga', 'Europe/Riga'], ['Lebanon', 'Beirut', 'Asia/Beirut'], ['Libya', 'Tripoli', 'Africa/Tripoli'],
    ['Lithuania', 'Vilnius', 'Europe/Vilnius'], ['Luxembourg', 'Luxembourg', 'Europe/Luxembourg'], ['Macao', 'Macao', 'Asia/Macau'], ['Madagascar', 'Antananarivo', 'Indian/Antananarivo'],
    ['Malaysia', 'Kuala Lumpur', 'Asia/Kuala_Lumpur'], ['Maldives', 'Malé', 'Indian/Maldives'], ['Malta', 'Valletta', 'Europe/Malta'], ['Mauritius', 'Port Louis', 'Indian/Mauritius'],
    ['Mexico', 'Mexico City (Central)', 'America/Mexico_City'], ['Mexico', 'Cancún', 'America/Cancun'], ['Mexico', 'Tijuana', 'America/Tijuana'], ['Mexico', 'Hermosillo', 'America/Hermosillo'],
    ['Moldova', 'Chișinău', 'Europe/Chisinau'], ['Mongolia', 'Ulaanbaatar', 'Asia/Ulaanbaatar'], ['Montenegro', 'Podgorica', 'Europe/Podgorica'], ['Morocco', 'Casablanca · Rabat', 'Africa/Casablanca'],
    ['Mozambique', 'Maputo', 'Africa/Maputo'], ['Myanmar', 'Yangon', 'Asia/Yangon'], ['Namibia', 'Windhoek', 'Africa/Windhoek'], ['Nepal', 'Kathmandu', 'Asia/Kathmandu'],
    ['Netherlands', 'Amsterdam', 'Europe/Amsterdam'], ['New Zealand', 'Auckland · Wellington', 'Pacific/Auckland'], ['Nicaragua', 'Managua', 'America/Managua'],
    ['Nigeria', 'Lagos · Abuja', 'Africa/Lagos'], ['North Macedonia', 'Skopje', 'Europe/Skopje'], ['Norway', 'Oslo', 'Europe/Oslo'], ['Oman', 'Muscat', 'Asia/Muscat'],
    ['Pakistan', 'Karachi · Lahore', 'Asia/Karachi'], ['Palestine', 'Gaza · Ramallah', 'Asia/Gaza'], ['Panama', 'Panama City', 'America/Panama'],
    ['Papua New Guinea', 'Port Moresby', 'Pacific/Port_Moresby'], ['Paraguay', 'Asunción', 'America/Asuncion'], ['Peru', 'Lima', 'America/Lima'], ['Philippines', 'Manila', 'Asia/Manila'],
    ['Poland', 'Warsaw', 'Europe/Warsaw'], ['Portugal', 'Lisbon', 'Europe/Lisbon'], ['Portugal', 'Azores', 'Atlantic/Azores'], ['Puerto Rico', 'San Juan', 'America/Puerto_Rico'],
    ['Qatar', 'Doha', 'Asia/Qatar'], ['Romania', 'Bucharest', 'Europe/Bucharest'],
    ['Russia', 'Moscow · St. Petersburg', 'Europe/Moscow'], ['Russia', 'Kaliningrad', 'Europe/Kaliningrad'], ['Russia', 'Yekaterinburg', 'Asia/Yekaterinburg'],
    ['Russia', 'Novosibirsk', 'Asia/Novosibirsk'], ['Russia', 'Krasnoyarsk', 'Asia/Krasnoyarsk'], ['Russia', 'Irkutsk', 'Asia/Irkutsk'], ['Russia', 'Vladivostok', 'Asia/Vladivostok'],
    ['Rwanda', 'Kigali', 'Africa/Kigali'], ['Samoa', 'Apia', 'Pacific/Apia'], ['Saudi Arabia', 'Riyadh · Jeddah', 'Asia/Riyadh'], ['Senegal', 'Dakar', 'Africa/Dakar'],
    ['Serbia', 'Belgrade', 'Europe/Belgrade'], ['Singapore', 'Singapore', 'Asia/Singapore'], ['Slovakia', 'Bratislava', 'Europe/Bratislava'], ['Slovenia', 'Ljubljana', 'Europe/Ljubljana'],
    ['South Africa', 'Johannesburg · Cape Town', 'Africa/Johannesburg'], ['South Korea', 'Seoul', 'Asia/Seoul'], ['Spain', 'Madrid · Barcelona', 'Europe/Madrid'],
    ['Spain', 'Canary Islands', 'Atlantic/Canary'], ['Sri Lanka', 'Colombo', 'Asia/Colombo'], ['Sudan', 'Khartoum', 'Africa/Khartoum'], ['Suriname', 'Paramaribo', 'America/Paramaribo'],
    ['Sweden', 'Stockholm', 'Europe/Stockholm'], ['Switzerland', 'Zurich · Geneva', 'Europe/Zurich'], ['Syria', 'Damascus', 'Asia/Damascus'], ['Taiwan', 'Taipei', 'Asia/Taipei'],
    ['Tajikistan', 'Dushanbe', 'Asia/Dushanbe'], ['Tanzania', 'Dar es Salaam', 'Africa/Dar_es_Salaam'], ['Thailand', 'Bangkok', 'Asia/Bangkok'], ['Timor-Leste', 'Dili', 'Asia/Dili'],
    ['Tonga', 'Nukuʻalofa', 'Pacific/Tongatapu'], ['Trinidad & Tobago', 'Port of Spain', 'America/Port_of_Spain'], ['Tunisia', 'Tunis', 'Africa/Tunis'],
    ['Turkey', 'Istanbul · Ankara', 'Europe/Istanbul'], ['Turkmenistan', 'Ashgabat', 'Asia/Ashgabat'], ['Uganda', 'Kampala', 'Africa/Kampala'], ['Ukraine', 'Kyiv', 'Europe/Kiev'],
    ['United Arab Emirates', 'Dubai · Abu Dhabi', 'Asia/Dubai'], ['United Kingdom', 'London', 'Europe/London'],
    ['United States', 'New York · Miami (Eastern)', 'America/New_York'], ['United States', 'Chicago · Dallas (Central)', 'America/Chicago'],
    ['United States', 'Denver (Mountain)', 'America/Denver'], ['United States', 'Phoenix (Arizona)', 'America/Phoenix'], ['United States', 'Los Angeles · Seattle (Pacific)', 'America/Los_Angeles'],
    ['United States', 'Anchorage (Alaska)', 'America/Anchorage'], ['United States', 'Honolulu (Hawaii)', 'Pacific/Honolulu'],
    ['Uruguay', 'Montevideo', 'America/Montevideo'], ['Uzbekistan', 'Tashkent', 'Asia/Tashkent'], ['Venezuela', 'Caracas', 'America/Caracas'], ['Vietnam', 'Hanoi · Ho Chi Minh City', 'Asia/Ho_Chi_Minh'],
    ['Yemen', 'Sanaa · Aden', 'Asia/Aden'], ['Zambia', 'Lusaka', 'Africa/Lusaka'], ['Zimbabwe', 'Harare', 'Africa/Harare'],
    // smaller countries, so every country in COUNTRIES_ALL can be picked
    ['Antigua & Barbuda', 'St. John’s', 'America/Antigua'], ['Benin', 'Porto-Novo · Cotonou', 'Africa/Porto-Novo'], ['Burkina Faso', 'Ouagadougou', 'Africa/Ouagadougou'],
    ['Burundi', 'Gitega · Bujumbura', 'Africa/Bujumbura'], ['Cape Verde', 'Praia', 'Atlantic/Cape_Verde'], ['Central African Republic', 'Bangui', 'Africa/Bangui'],
    ['Chad', 'N’Djamena', 'Africa/Ndjamena'], ['Comoros', 'Moroni', 'Indian/Comoro'], ['Congo - Brazzaville', 'Brazzaville', 'Africa/Brazzaville'],
    ['Congo - Kinshasa', 'Kinshasa', 'Africa/Kinshasa'], ['Congo - Kinshasa', 'Lubumbashi', 'Africa/Lubumbashi'], ['Djibouti', 'Djibouti', 'Africa/Djibouti'],
    ['Dominica', 'Roseau', 'America/Dominica'], ['Equatorial Guinea', 'Malabo', 'Africa/Malabo'], ['Eritrea', 'Asmara', 'Africa/Asmara'], ['Eswatini', 'Mbabane', 'Africa/Mbabane'],
    ['Gabon', 'Libreville', 'Africa/Libreville'], ['Gambia', 'Banjul', 'Africa/Banjul'], ['Grenada', 'St. George’s', 'America/Grenada'], ['Guinea', 'Conakry', 'Africa/Conakry'],
    ['Guinea-Bissau', 'Bissau', 'Africa/Bissau'], ['Kiribati', 'Tarawa', 'Pacific/Tarawa'], ['Kosovo', 'Pristina', 'Europe/Belgrade'], ['Lesotho', 'Maseru', 'Africa/Maseru'],
    ['Liberia', 'Monrovia', 'Africa/Monrovia'], ['Liechtenstein', 'Vaduz', 'Europe/Vaduz'], ['Malawi', 'Lilongwe · Blantyre', 'Africa/Blantyre'], ['Mali', 'Bamako', 'Africa/Bamako'],
    ['Marshall Islands', 'Majuro', 'Pacific/Majuro'], ['Mauritania', 'Nouakchott', 'Africa/Nouakchott'], ['Micronesia', 'Pohnpei', 'Pacific/Pohnpei'], ['Monaco', 'Monaco', 'Europe/Monaco'],
    ['Nauru', 'Yaren', 'Pacific/Nauru'], ['Niger', 'Niamey', 'Africa/Niamey'], ['Palau', 'Ngerulmud', 'Pacific/Palau'], ['San Marino', 'San Marino', 'Europe/San_Marino'],
    ['São Tomé & Príncipe', 'São Tomé', 'Africa/Sao_Tome'], ['Seychelles', 'Victoria', 'Indian/Mahe'], ['Sierra Leone', 'Freetown', 'Africa/Freetown'],
    ['Solomon Islands', 'Honiara', 'Pacific/Guadalcanal'], ['Somalia', 'Mogadishu', 'Africa/Mogadishu'], ['South Sudan', 'Juba', 'Africa/Juba'],
    ['St. Kitts & Nevis', 'Basseterre', 'America/St_Kitts'], ['St. Lucia', 'Castries', 'America/St_Lucia'], ['St. Vincent & Grenadines', 'Kingstown', 'America/St_Vincent'],
    ['Togo', 'Lomé', 'Africa/Lome'], ['Tuvalu', 'Funafuti', 'Pacific/Funafuti'], ['Vanuatu', 'Port Vila', 'Pacific/Efate'], ['Vatican City', 'Vatican City', 'Europe/Vatican'],
    // territories and islands, so learners there find their own place too
    ['American Samoa', 'Pago Pago', 'Pacific/Pago_Pago'], ['Anguilla', 'The Valley', 'America/Anguilla'], ['Aruba', 'Oranjestad', 'America/Aruba'],
    ['Bermuda', 'Hamilton', 'Atlantic/Bermuda'], ['British Virgin Islands', 'Road Town', 'America/Tortola'], ['Cayman Islands', 'George Town', 'America/Cayman'],
    ['Cook Islands', 'Avarua', 'Pacific/Rarotonga'], ['Curaçao', 'Willemstad', 'America/Curacao'], ['Falkland Islands', 'Stanley', 'Atlantic/Stanley'],
    ['Faroe Islands', 'Tórshavn', 'Atlantic/Faroe'], ['French Guiana', 'Cayenne', 'America/Cayenne'], ['French Polynesia', 'Papeete', 'Pacific/Tahiti'],
    ['Gibraltar', 'Gibraltar', 'Europe/Gibraltar'], ['Greenland', 'Nuuk', 'America/Nuuk'], ['Guadeloupe', 'Basse-Terre', 'America/Guadeloupe'],
    ['Guam', 'Hagåtña', 'Pacific/Guam'], ['Guernsey', 'St. Peter Port', 'Europe/Guernsey'], ['Isle of Man', 'Douglas', 'Europe/Isle_of_Man'],
    ['Jersey', 'St. Helier', 'Europe/Jersey'], ['Martinique', 'Fort-de-France', 'America/Martinique'], ['Mayotte', 'Mamoudzou', 'Indian/Mayotte'],
    ['New Caledonia', 'Nouméa', 'Pacific/Noumea'], ['Northern Mariana Islands', 'Saipan', 'Pacific/Saipan'], ['Réunion', 'Saint-Denis', 'Indian/Reunion'],
    ['Turks & Caicos', 'Cockburn Town', 'America/Grand_Turk'], ['US Virgin Islands', 'Charlotte Amalie', 'America/St_Thomas'], ['Western Sahara', 'Laayoune', 'Africa/El_Aaiun']
  ];
  const TERRITORIES = ['American Samoa', 'Anguilla', 'Aruba', 'Bermuda', 'British Virgin Islands', 'Cayman Islands', 'Cook Islands', 'Curaçao',
    'Falkland Islands', 'Faroe Islands', 'French Guiana', 'French Polynesia', 'Gibraltar', 'Greenland', 'Guadeloupe', 'Guam', 'Guernsey', 'Isle of Man',
    'Jersey', 'Martinique', 'Mayotte', 'New Caledonia', 'Northern Mariana Islands', 'Réunion', 'Turks & Caicos', 'US Virgin Islands', 'Western Sahara'];
  TERRITORIES.forEach(t => { if (!COUNTRIES_ALL.includes(t)) COUNTRIES_ALL.push(t); });
  COUNTRIES_ALL.sort((a, b) => a.localeCompare(b));
  /* One country = one clock. Every learner in a country shares that country's representative time zone (the first one
     listed above: the capital or the biggest city, e.g. United States → New York), so a country is never split in two. */
  const COUNTRY_TZ = {};
  TIME_ZONES.forEach(([c, , tz]) => { if (!COUNTRY_TZ[c]) COUNTRY_TZ[c] = tz; });
  const countryTz = c => COUNTRY_TZ[c] || null;
  // a time zone (from this device) → the country it belongs to, to suggest a country at sign-up
  const countryOfTz = tz => { const z = TIME_ZONES.find(r => r[2] === tz); return z ? z[0] : null; };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const offsets = {};
  function offset(tz) {           // "GMT+9", worked out by the browser so summer time is right
    if (offsets[tz] != null) return offsets[tz];
    try { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(x => x.type === 'timeZoneName');
      offsets[tz] = p ? p.value.replace('GMT', 'UTC') : ''; }
    catch (e) { offsets[tz] = ''; }
    return offsets[tz];
  }
  const opt = (value, label, cur) => `<option value="${esc(value)}" ${value === cur ? 'selected' : ''}>${esc(label)}</option>`;

  /* <option>s for the country <select>: the most common countries first, then every country A to Z. */
  function countryOptions(cur, top) {
    top = top || [];
    const rest = COUNTRIES_ALL.filter(c => !top.includes(c));
    const known = top.includes(cur) || COUNTRIES_ALL.includes(cur) || cur === 'Other';
    return `<option value="" ${cur ? '' : 'selected'} disabled>Choose your country</option>` +
      (cur && !known ? opt(cur, cur, cur) : '') +
      `<optgroup label="Most Korean learners">${top.map(c => opt(c, c, cur)).join('')}</optgroup>` +
      `<optgroup label="All countries (A–Z)">${rest.map(c => opt(c, c, cur)).join('')}</optgroup>` +
      `<optgroup label="Not listed">${opt('Other', 'Other', cur)}</optgroup>`;
  }

  /* <option>s for the time zone <select>: your country first, then every country, then all other time zones. */
  function tzOptions(cur, country) {
    const label = ([c, city, tz]) => `${c} · ${city}${offset(tz) ? ` (${offset(tz)})` : ''}`;
    const listed = new Set(TIME_ZONES.map(z => z[2]));
    const mine = TIME_ZONES.filter(z => z[0] === country);
    let out = '';
    if (cur && !listed.has(cur)) out += opt(cur, `${cur}${offset(cur) ? ` (${offset(cur)})` : ''}`, cur);
    if (mine.length) out += `<optgroup label="${esc(country)}">${mine.map(z => opt(z[2], label(z), cur)).join('')}</optgroup>`;
    out += `<optgroup label="All countries (A–Z)">${TIME_ZONES.filter(z => z[0] !== country).map(z => opt(z[2], label(z), cur)).join('')}</optgroup>`;
    let others = [];
    try { others = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).filter(z => !listed.has(z) && z !== cur); } catch (e) {}
    if (!others.includes('UTC') && !listed.has('UTC') && cur !== 'UTC') others.unshift('UTC');
    out += `<optgroup label="Other time zones">${others.map(z => opt(z, z.replace(/_/g, ' ') + (offset(z) ? ` (${offset(z)})` : ''), cur)).join('')}</optgroup>`;
    return out;
  }

  /* One <select> for both: "United States · New York (UTC-5)". value = "country|time zone".
     top: the countries with the most learners, shown first. cur: current country and time zone. */
  function placeOptions(curCountry, curTz, top) {
    top = top || [];
    const count = {}; TIME_ZONES.forEach(z => { count[z[0]] = (count[z[0]] || 0) + 1; });
    const lab = ([c, city, tz]) => `${c}${count[c] > 1 ? ` · ${city}` : ''}${offset(tz) ? ` (${offset(tz)})` : ''}`;
    const val = z => `${z[0]}|${z[2]}`;
    // what to select: the exact pair, else the first place in that time zone (your own country first), else "Other"
    let sel = curCountry && curTz ? `${curCountry}|${curTz}` : '';
    const exact = TIME_ZONES.some(z => val(z) === sel);
    let extra = '';
    if (!exact && curTz) {
      const rank = c => c === curCountry ? -1 : top.includes(c) ? top.indexOf(c) : 999;
      const sameTz = TIME_ZONES.filter(z => z[2] === curTz).sort((a, b) => rank(a[0]) - rank(b[0]));
      if (curCountry && curCountry !== 'Other' && !sameTz.some(z => z[0] === curCountry)) {
        sel = `${curCountry}|${curTz}`;                              // a pair we don't list: keep it as it is
        extra = opt(sel, `${curCountry} · ${curTz.replace(/_/g, ' ')}${offset(curTz) ? ` (${offset(curTz)})` : ''}`, sel);
      } else sel = sameTz.length ? val(sameTz[0]) : `Other|${curTz}`;
    }
    const byTop = TIME_ZONES.filter(z => top.includes(z[0])).sort((a, b) => top.indexOf(a[0]) - top.indexOf(b[0]));
    const rest = TIME_ZONES.filter(z => !top.includes(z[0])).sort((a, b) => a[0].localeCompare(b[0]));
    const listed = new Set(TIME_ZONES.map(z => z[2]));
    let others = [];
    try { others = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).filter(z => !listed.has(z)); } catch (e) {}
    if (curTz && !listed.has(curTz) && !others.includes(curTz)) others.unshift(curTz);
    if (!others.includes('UTC')) others.unshift('UTC');
    return `<option value="" ${sel ? '' : 'selected'} disabled>Choose where you live</option>${extra}` +
      `<optgroup label="Most Korean learners">${byTop.map(z => opt(val(z), lab(z), sel)).join('')}</optgroup>` +
      `<optgroup label="All countries (A–Z)">${rest.map(z => opt(val(z), lab(z), sel)).join('')}</optgroup>` +
      `<optgroup label="Not listed: choose a time zone">${others.map(z => opt(`Other|${z}`, `Other · ${z.replace(/_/g, ' ')}${offset(z) ? ` (${offset(z)})` : ''}`, sel)).join('')}</optgroup>`;
  }
  const parsePlace = v => { const i = String(v || '').indexOf('|'); return i < 0 ? null : { country: v.slice(0, i), timezone: v.slice(i + 1) }; };

  /* One <select> of countries only: "United States (UTC-5)". value = "country|its representative time zone". */
  function countryPlaceOptions(cur, top) {
    top = (top || []).filter(c => COUNTRY_TZ[c]);
    const val = c => `${c}|${COUNTRY_TZ[c]}`, sel = cur && COUNTRY_TZ[cur] ? val(cur) : '';
    const lab = c => `${c}${offset(COUNTRY_TZ[c]) ? ` (${offset(COUNTRY_TZ[c])})` : ''}`;
    const all = COUNTRIES_ALL.filter(c => COUNTRY_TZ[c]);
    return `<option value="" ${sel ? '' : 'selected'} disabled>Choose your country</option>` +
      `<optgroup label="Most Korean learners">${top.map(c => opt(val(c), lab(c), sel)).join('')}</optgroup>` +
      `<optgroup label="All countries and places (A–Z)">${all.filter(c => !top.includes(c)).map(c => opt(val(c), lab(c), sel)).join('')}</optgroup>`;
  }

  window.Places = { COUNTRIES_ALL, TIME_ZONES, COUNTRY_TZ, countryTz, countryOfTz, countryOptions, tzOptions, placeOptions, countryPlaceOptions, parsePlace };
})();
