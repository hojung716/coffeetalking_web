/* Where each country sits on the globe: [longitude, latitude], roughly the middle of the country.
   Keys are the same names as Places.COUNTRIES_ALL (profiles.country). Used by world.js.
   Exposes window.CountryGeo = { POS, pos(name) }. */
(function () {
  'use strict';
  const POS = {
    'Afghanistan':[66,34],'Albania':[20,41.1],'Algeria':[2.6,28],'Andorra':[1.6,42.5],'Angola':[17.5,-12.3],'Antigua & Barbuda':[-61.8,17.1],
    'Argentina':[-64,-34],'Armenia':[44.9,40.2],'Australia':[134,-25.5],'Austria':[14.5,47.5],'Azerbaijan':[47.6,40.3],'Bahamas':[-77.4,24.3],
    'Bahrain':[50.6,26],'Bangladesh':[90.3,23.8],'Barbados':[-59.6,13.2],'Belarus':[28,53.7],'Belgium':[4.5,50.6],'Belize':[-88.7,17.2],
    'Benin':[2.3,9.5],'Bhutan':[90.4,27.4],'Bolivia':[-64.7,-16.7],'Bosnia & Herzegovina':[17.8,44.2],'Botswana':[24,-22.3],'Brazil':[-52,-10.5],
    'Brunei':[114.7,4.5],'Bulgaria':[25.2,42.7],'Burkina Faso':[-1.6,12.3],'Burundi':[29.9,-3.4],'Cambodia':[104.9,12.6],'Cameroon':[12.4,5.7],
    'Canada':[-102,58],'Cape Verde':[-23.6,15.1],'Central African Republic':[20.9,6.6],'Chad':[18.7,15.4],'Chile':[-71,-33.5],'China':[104,35],
    'Colombia':[-73.1,4],'Comoros':[43.3,-11.7],'Congo - Brazzaville':[15.2,-0.7],'Congo - Kinshasa':[23.6,-2.9],'Costa Rica':[-84.1,9.9],
    'Côte d’Ivoire':[-5.5,7.6],'Croatia':[16,45.4],'Cuba':[-79,21.6],'Cyprus':[33.2,35.1],'Czechia':[15.3,49.8],'Denmark':[9.9,56.1],
    'Djibouti':[42.6,11.8],'Dominica':[-61.4,15.4],'Dominican Republic':[-70.5,18.9],'Ecuador':[-78.4,-1.5],'Egypt':[30.8,26.6],
    'El Salvador':[-88.9,13.7],'Equatorial Guinea':[10.3,1.6],'Eritrea':[39,15.2],'Estonia':[25.5,58.7],'Eswatini':[31.5,-26.5],'Ethiopia':[39.6,8.6],
    'Fiji':[178,-17.8],'Finland':[26,64],'France':[2.4,46.6],'Gabon':[11.6,-0.6],'Gambia':[-15.4,13.4],'Georgia':[43.4,42.2],'Germany':[10.4,51.1],
    'Ghana':[-1.2,7.9],'Greece':[22,39.1],'Grenada':[-61.7,12.1],'Guatemala':[-90.3,15.7],'Guinea':[-10.9,10.4],'Guinea-Bissau':[-15,12],
    'Guyana':[-58.9,4.9],'Haiti':[-72.5,19],'Honduras':[-86.6,14.8],'Hong Kong':[114.17,22.32],'Hungary':[19.4,47.2],'Iceland':[-18.6,64.9],
    'India':[79,22],'Indonesia':[117,-2.5],'Iran':[53.7,32.4],'Iraq':[43.7,33.2],'Ireland':[-8,53.2],'Israel':[34.9,31.4],'Italy':[12.6,42.8],
    'Jamaica':[-77.3,18.1],'Japan':[138.5,36.5],'Jordan':[36.6,31.2],'Kazakhstan':[67,48],'Kenya':[37.9,0.2],'Kiribati':[-157.4,1.9],
    'Kosovo':[20.9,42.6],'Kuwait':[47.6,29.3],'Kyrgyzstan':[74.6,41.3],'Laos':[102.5,19.5],'Latvia':[24.6,56.9],'Lebanon':[35.9,33.9],
    'Lesotho':[28.2,-29.6],'Liberia':[-9.4,6.4],'Libya':[17.2,26.4],'Liechtenstein':[9.55,47.15],'Lithuania':[23.9,55.2],'Luxembourg':[6.1,49.8],
    'Macao':[113.55,22.16],'Madagascar':[46.9,-19.4],'Malawi':[34.3,-13.3],'Malaysia':[102,4.2],'Maldives':[73.5,3.2],'Mali':[-2,17.6],
    'Malta':[14.4,35.9],'Marshall Islands':[171.2,7.1],'Mauritania':[-10.9,20.3],'Mauritius':[57.6,-20.3],'Mexico':[-102.5,23.6],
    'Micronesia':[158.2,6.9],'Moldova':[28.4,47.4],'Monaco':[7.42,43.74],'Mongolia':[103.8,46.9],'Montenegro':[19.3,42.7],'Morocco':[-7.1,31.8],
    'Mozambique':[35.5,-18.7],'Myanmar':[96,21],'Namibia':[18.5,-22.6],'Nauru':[166.9,-0.5],'Nepal':[84.1,28.4],'Netherlands':[5.3,52.1],
    'New Zealand':[172.5,-41.5],'Nicaragua':[-85.2,12.9],'Niger':[8.1,17.6],'Nigeria':[8.7,9.1],'North Macedonia':[21.7,41.6],'Norway':[9,61.5],
    'Oman':[57.5,21.5],'Pakistan':[69.3,30.4],'Palau':[134.6,7.5],'Palestine':[35.2,31.9],'Panama':[-80.8,8.5],'Papua New Guinea':[144,-6.3],
    'Paraguay':[-58.4,-23.4],'Peru':[-75,-9.2],'Philippines':[122,12.9],'Poland':[19.1,52],'Portugal':[-8.2,39.6],'Puerto Rico':[-66.5,18.2],
    'Qatar':[51.2,25.3],'Romania':[25,45.9],'Russia':[95,61],'Rwanda':[29.9,-2],'Samoa':[-172.1,-13.8],'San Marino':[12.46,43.94],
    'São Tomé & Príncipe':[6.6,0.2],'Saudi Arabia':[45,24],'Senegal':[-14.5,14.5],'Serbia':[21,44],'Seychelles':[55.5,-4.7],'Sierra Leone':[-11.8,8.5],
    'Singapore':[103.82,1.35],'Slovakia':[19.7,48.7],'Slovenia':[14.9,46.1],'Solomon Islands':[160.2,-9.6],'Somalia':[46.2,5.2],
    'South Africa':[24.7,-29],'South Korea':[127.8,36.4],'South Sudan':[30.2,7.3],'Spain':[-3.7,40.2],'Sri Lanka':[80.7,7.9],
    'St. Kitts & Nevis':[-62.8,17.3],'St. Lucia':[-61,13.9],'St. Vincent & Grenadines':[-61.2,13.25],'Sudan':[30.2,15.5],'Suriname':[-56,4],
    'Sweden':[15,62],'Switzerland':[8.2,46.8],'Syria':[38.5,35],'Taiwan':[121,23.7],'Tajikistan':[71.3,38.9],'Tanzania':[34.9,-6.4],
    'Thailand':[101,15.1],'Timor-Leste':[125.7,-8.9],'Togo':[0.8,8.6],'Tonga':[-175.2,-21.2],'Trinidad & Tobago':[-61.2,10.7],'Tunisia':[9.5,34],
    'Turkey':[35.2,39],'Turkmenistan':[59.6,39],'Tuvalu':[179.2,-7.1],'Uganda':[32.3,1.4],'Ukraine':[31.2,49],'United Arab Emirates':[54,24],
    'United Kingdom':[-2,54],'United States':[-98.5,39.5],'Uruguay':[-56,-32.8],'Uzbekistan':[64.6,41.4],'Vanuatu':[166.9,-15.4],
    'Vatican City':[12.45,41.9],'Venezuela':[-66.6,7],'Vietnam':[106,16],'Yemen':[48.5,15.6],'Zambia':[27.8,-13.1],'Zimbabwe':[29.2,-19],
    // territories and islands
    'American Samoa':[-170.7,-14.3],'Anguilla':[-63.05,18.22],'Aruba':[-69.97,12.52],'Bermuda':[-64.75,32.3],'British Virgin Islands':[-64.6,18.42],
    'Cayman Islands':[-81.25,19.3],'Cook Islands':[-159.78,-21.23],'Curaçao':[-68.99,12.17],'Falkland Islands':[-59.5,-51.75],'Faroe Islands':[-6.9,62],
    'French Guiana':[-53.1,3.9],'French Polynesia':[-149.4,-17.65],'Gibraltar':[-5.35,36.14],'Greenland':[-42,72],'Guadeloupe':[-61.55,16.25],
    'Guam':[144.79,13.44],'Guernsey':[-2.58,49.45],'Isle of Man':[-4.5,54.2],'Jersey':[-2.13,49.21],'Martinique':[-61,14.64],'Mayotte':[45.15,-12.8],
    'New Caledonia':[165.6,-21.3],'Northern Mariana Islands':[145.7,15.2],'Réunion':[55.5,-21.1],'Turks & Caicos':[-71.8,21.8],
    'US Virgin Islands':[-64.9,18.34],'Western Sahara':[-12.9,24.2]
  };
  window.CountryGeo = { POS, pos: name => POS[name] || null };
})();
