/* Reference data and sample flights. No screen code in here.
   Real: cards, banks and transfer ratios. Made up: every sample flight, seat and price. */
(function(root){
'use strict';

/* code|city|airport name, if a city has several|latitude|longitude|1 = big airport, 2 = shown in cheap flights */
var AREAS=[
 {id:'us',n:'United States',a:`ATL|Atlanta||33.64|-84.43|2
LAX|Los Angeles|LAX|33.94|-118.41|2
BUR|Los Angeles|Burbank|34.2|-118.36|0
SNA|Los Angeles|Orange County|33.68|-117.87|0
ONT|Los Angeles|Ontario|34.06|-117.6|0
LGB|Los Angeles|Long Beach|33.82|-118.15|0
ORD|Chicago|O’Hare|41.98|-87.9|2
MDW|Chicago|Midway|41.79|-87.75|1
DFW|Dallas|Fort Worth|32.9|-97.04|2
DAL|Dallas|Love Field|32.85|-96.85|0
DEN|Denver||39.86|-104.67|2
JFK|New York|JFK|40.64|-73.78|2
EWR|New York|Newark|40.69|-74.17|2
LGA|New York|LaGuardia|40.78|-73.87|1
SFO|San Francisco|SFO|37.62|-122.38|2
OAK|San Francisco|Oakland|37.72|-122.22|0
SJC|San Francisco|San Jose|37.36|-121.93|0
SEA|Seattle||47.45|-122.31|2
LAS|Las Vegas||36.08|-115.15|2
MCO|Orlando||28.43|-81.31|2
MIA|Miami|MIA|25.79|-80.29|2
FLL|Miami|Fort Lauderdale|26.07|-80.15|1
PBI|Miami|West Palm Beach|26.68|-80.1|0
CLT|Charlotte||35.21|-80.94|1
PHX|Phoenix||33.43|-112.01|2
IAH|Houston|Intercontinental|29.98|-95.34|2
HOU|Houston|Hobby|29.65|-95.28|0
BOS|Boston||42.36|-71.01|2
MSP|Minneapolis||44.88|-93.22|1
DTW|Detroit||42.21|-83.35|1
PHL|Philadelphia||39.87|-75.24|1
SLC|Salt Lake City||40.79|-111.98|2
IAD|Washington|Dulles|38.95|-77.46|2
DCA|Washington|Reagan|38.85|-77.04|1
BWI|Washington|Baltimore|39.18|-76.67|1
SAN|San Diego||32.73|-117.19|2
TPA|Tampa||27.98|-82.53|2
AUS|Austin||30.19|-97.67|2
BNA|Nashville||36.12|-86.68|2
MSY|New Orleans||29.99|-90.26|2
HNL|Honolulu||21.32|-157.92|2
OGG|Maui||20.9|-156.43|2
KOA|Kona||19.74|-156.05|0
LIH|Kauai||21.98|-159.34|0
PDX|Portland||45.59|-122.6|2
ANC|Anchorage||61.17|-150|1
RDU|Raleigh||35.88|-78.79|1
STL|St. Louis||38.75|-90.37|1
SMF|Sacramento||38.7|-121.59|0
MCI|Kansas City||39.3|-94.71|1
CLE|Cleveland||41.41|-81.85|1
IND|Indianapolis||39.72|-86.29|1
PIT|Pittsburgh||40.49|-80.23|1
CMH|Columbus||39.99|-82.89|1
CVG|Cincinnati||39.05|-84.66|1
SAT|San Antonio||29.53|-98.47|1
JAX|Jacksonville||30.49|-81.69|1
RSW|Fort Myers||26.54|-81.76|0
BDL|Hartford||41.94|-72.68|1
MKE|Milwaukee||42.95|-87.9|1
MEM|Memphis||35.04|-89.98|1
OMA|Omaha||41.3|-95.89|0
BUF|Buffalo||42.94|-78.73|0
ABQ|Albuquerque||35.04|-106.61|1
OKC|Oklahoma City||35.39|-97.6|0
TUS|Tucson||32.12|-110.94|0
TUL|Tulsa||36.2|-95.89|0
RNO|Reno||39.5|-119.77|0
BOI|Boise||43.56|-116.22|0
GEG|Spokane||47.62|-117.53|0
PVD|Providence||41.72|-71.43|0
RIC|Richmond||37.51|-77.32|0
ORF|Norfolk||36.89|-76.2|0
CHS|Charleston||32.9|-80.04|0
SAV|Savannah||32.13|-81.2|0
GSP|Greenville||34.9|-82.22|0
SDF|Louisville||38.17|-85.74|0
LIT|Little Rock||34.73|-92.22|0
DSM|Des Moines||41.53|-93.66|0
ELP|El Paso||31.81|-106.38|0
PSP|Palm Springs||33.83|-116.51|0
SBA|Santa Barbara||34.43|-119.84|0
FAT|Fresno||36.78|-119.72|0
BZN|Bozeman||45.78|-111.15|0
JAC|Jackson Hole||43.61|-110.74|0
ASE|Aspen||39.22|-106.87|0
BTV|Burlington||44.47|-73.15|0
PWM|Portland, Maine||43.65|-70.31|0
ALB|Albany||42.75|-73.8|0
ROC|Rochester||43.12|-77.67|0
SYR|Syracuse||43.11|-76.11|0
BHM|Birmingham, Alabama||33.56|-86.75|0
HSV|Huntsville||34.64|-86.78|0
GRR|Grand Rapids||42.88|-85.52|0
MSN|Madison||43.14|-89.34|0
FAI|Fairbanks||64.82|-147.86|0
SJU|San Juan||18.44|-66|1`},
 {id:'ca',n:'Canada',a:`YVR|Vancouver||49.19|-123.18|2
YYZ|Toronto|Pearson|43.68|-79.63|2
YTZ|Toronto|Billy Bishop|43.63|-79.4|0
YUL|Montreal||45.47|-73.74|2
YYC|Calgary||51.12|-114.01|2
YOW|Ottawa||45.32|-75.67|2
YEG|Edmonton||53.31|-113.58|2
YHZ|Halifax||44.88|-63.51|2
YQB|Quebec City||46.79|-71.39|2
YWG|Winnipeg||49.91|-97.24|1
YYJ|Victoria||48.65|-123.43|0
YLW|Kelowna||49.96|-119.38|0
YXE|Saskatoon||52.17|-106.7|0
YQR|Regina||50.43|-104.67|0`},
 {id:'eu',n:'Europe',a:`LHR|London|Heathrow|51.47|-0.45|2
LGW|London|Gatwick|51.15|-0.19|2
STN|London|Stansted|51.89|0.24|0
LCY|London|City|51.5|0.05|0
CDG|Paris|Charles de Gaulle|49.01|2.55|2
ORY|Paris|Orly|48.73|2.36|2
AMS|Amsterdam||52.31|4.76|2
FRA|Frankfurt||50.03|8.57|2
MUC|Munich||48.35|11.79|2
BER|Berlin||52.36|13.5|2
ZRH|Zurich||47.46|8.55|2
GVA|Geneva||46.24|6.11|1
MAD|Madrid||40.49|-3.57|2
BCN|Barcelona||41.3|2.08|2
LIS|Lisbon||38.77|-9.13|2
OPO|Porto||41.24|-8.68|0
FCO|Rome||41.8|12.25|2
MXP|Milan||45.63|8.72|2
VCE|Venice||45.51|12.35|2
NAP|Naples||40.89|14.29|0
ATH|Athens||37.94|23.95|2
IST|Istanbul||41.28|28.74|2
DUB|Dublin||53.42|-6.27|2
EDI|Edinburgh||55.95|-3.37|2
MAN|Manchester||53.35|-2.28|1
BHX|Birmingham||52.45|-1.75|0
GLA|Glasgow||55.87|-4.43|0
CPH|Copenhagen||55.62|12.66|2
ARN|Stockholm||59.65|17.92|2
OSL|Oslo||60.19|11.1|2
HEL|Helsinki||60.32|24.96|1
KEF|Reykjavik||63.99|-22.61|2
BRU|Brussels||50.9|4.48|2
VIE|Vienna||48.11|16.57|2
PRG|Prague||50.1|14.26|2
BUD|Budapest||47.44|19.26|2
WAW|Warsaw||52.17|20.97|1
NCE|Nice||43.66|7.22|1
DUS|Dusseldorf||51.29|6.77|0
HAM|Hamburg||53.63|9.99|0
LYS|Lyon||45.73|5.08|0
AGP|Malaga||36.67|-4.5|0
PMI|Palma||39.55|2.74|0
SVQ|Seville||37.42|-5.89|0
BLQ|Bologna||44.53|11.29|0
FLR|Florence||43.81|11.2|0
JTR|Santorini||36.4|25.48|0
SPU|Split||43.54|16.3|0
DBV|Dubrovnik||42.56|18.27|0
ZAG|Zagreb||45.74|16.07|0
BEG|Belgrade||44.82|20.31|0
OTP|Bucharest||44.57|26.1|0
SOF|Sofia||42.7|23.41|0
LUX|Luxembourg||49.63|6.2|0`},
 {id:'me',n:'Saudi Arabia and the Gulf',a:`DXB|Dubai||25.25|55.36|2
AUH|Abu Dhabi||24.43|54.65|2
DOH|Doha||25.27|51.61|2
RUH|Riyadh||24.96|46.7|2
JED|Jeddah||21.68|39.16|2
MED|Medina||24.55|39.71|2
DMM|Dammam||26.47|49.8|1
BAH|Bahrain||26.27|50.63|1
KWI|Kuwait City||29.23|47.97|1
MCT|Muscat||23.59|58.28|1`},
 {id:'in',n:'India',a:`DEL|Delhi||28.57|77.1|2
BOM|Mumbai||19.09|72.87|2
HYD|Hyderabad||17.24|78.43|2
BLR|Bengaluru||13.2|77.71|2
MAA|Chennai||12.99|80.17|2
CCU|Kolkata||22.65|88.45|2
AMD|Ahmedabad||23.07|72.63|2
COK|Kochi||10.15|76.4|2
GOI|Goa||15.38|73.83|0
PNQ|Pune||18.58|73.92|0
TRV|Thiruvananthapuram||8.48|76.92|0
ATQ|Amritsar||31.71|74.8|0
JAI|Jaipur||26.82|75.81|0
LKO|Lucknow||26.76|80.89|0`},
 {id:'my',n:'Malaysia',a:`KUL|Kuala Lumpur||2.75|101.71|2
PEN|Penang||5.3|100.28|2
LGK|Langkawi||6.33|99.73|0
BKI|Kota Kinabalu||5.94|116.05|0
KCH|Kuching||1.48|110.35|0
JHB|Johor Bahru||1.64|103.67|0`},
 {id:'oz',n:'Australia and New Zealand',a:`SYD|Sydney||-33.94|151.18|2
MEL|Melbourne||-37.67|144.84|2
BNE|Brisbane||-27.38|153.12|2
PER|Perth||-31.94|115.97|2
ADL|Adelaide||-34.95|138.53|1
CNS|Cairns||-16.88|145.75|0
OOL|Gold Coast||-28.16|153.51|0
HBA|Hobart||-42.84|147.51|0
AKL|Auckland||-37.01|174.79|2
CHC|Christchurch||-43.49|172.53|2
ZQN|Queenstown||-45.02|168.74|2
WLG|Wellington||-41.33|174.81|2`},
 {id:'zm',n:'Zambia',a:`LUN|Lusaka||-15.33|28.45|2
LVI|Livingstone||-17.82|25.82|2
NLA|Ndola||-12.99|28.66|0`},
 {id:'xx',n:'Everywhere else',a:`HND|Tokyo|Haneda|35.55|139.78|1
NRT|Tokyo|Narita|35.77|140.39|1
KIX|Osaka||34.43|135.24|1
ICN|Seoul||37.46|126.44|1
TPE|Taipei||25.08|121.23|1
HKG|Hong Kong||22.31|113.91|1
PVG|Shanghai||31.14|121.81|1
PEK|Beijing||40.08|116.58|1
SIN|Singapore||1.36|103.99|1
BKK|Bangkok||13.69|100.75|1
HKT|Phuket||8.11|98.31|0
SGN|Ho Chi Minh City||10.82|106.65|0
HAN|Hanoi||21.22|105.81|0
MNL|Manila||14.51|121.02|1
CGK|Jakarta||-6.13|106.66|1
DPS|Bali||-8.75|115.17|1
CMB|Colombo||7.18|79.88|0
MLE|Maldives||4.19|73.53|0
KHI|Karachi||24.91|67.16|0
LHE|Lahore||31.52|74.4|0
ISB|Islamabad||33.55|72.83|0
DAC|Dhaka||23.84|90.4|0
KTM|Kathmandu||27.7|85.36|0
AMM|Amman||31.72|35.99|0
TLV|Tel Aviv||32.01|34.89|0
CAI|Cairo||30.12|31.41|1
CMN|Casablanca||33.37|-7.59|0
ADD|Addis Ababa||8.98|38.8|1
NBO|Nairobi||-1.32|36.93|1
JNB|Johannesburg||-26.14|28.25|1
CPT|Cape Town||-33.97|18.6|1
DAR|Dar es Salaam||-6.88|39.2|0
ZNZ|Zanzibar||-6.22|39.22|0
HRE|Harare||-17.93|31.09|0
LOS|Lagos||6.58|3.32|0
ACC|Accra||5.61|-0.17|0
MEX|Mexico City||19.44|-99.07|1
CUN|Cancun||21.04|-86.87|1
SJD|Los Cabos||23.15|-109.72|0
PVR|Puerto Vallarta||20.68|-105.25|0
GDL|Guadalajara||20.52|-103.31|0
MBJ|Montego Bay||18.5|-77.91|0
PUJ|Punta Cana||18.57|-68.36|0
NAS|Nassau||25.04|-77.47|0
AUA|Aruba||12.5|-70.02|0
SXM|St. Maarten||18.04|-63.11|0
SJO|San Jose, Costa Rica||9.99|-84.21|0
LIR|Liberia, Costa Rica||10.59|-85.54|0
PTY|Panama City||9.07|-79.38|1
BOG|Bogota||4.7|-74.15|1
LIM|Lima||-12.02|-77.11|1
SCL|Santiago||-33.39|-70.79|1
EZE|Buenos Aires||-34.82|-58.54|1
GRU|Sao Paulo||-23.43|-46.47|1
GIG|Rio de Janeiro||-22.81|-43.25|0
NAN|Fiji||-17.76|177.44|0
PPT|Tahiti||-17.55|-149.61|0`}];
var AIRPORTS=[],BY={},CITY={};
AREAS.forEach(function(z){
  z.a.split('\n').forEach(function(l){
    var p=l.split('|'),lat=+p[3],lon=+p[4],a={c:p[0],city:p[1],n:p[1]+(p[2]?' '+p[2]:''),area:z.id,lat:lat,lon:lon,big:+p[5]>0,deal:p[5]==='2'};
    /* bigger areas, only used by the sample flights */
    a.r={us:'NA',ca:'NA',eu:'EU',me:'ME',in:'ASIA',my:'ASIA',oz:'OCE',zm:'ME'}[z.id]||(lon>90?'ASIA':lon<-30?'LATAM':'ME');
    AIRPORTS.push(a);BY[a.c]=a;(CITY[a.city]=CITY[a.city]||{n:a.city,area:z.id,list:[]}).list.push(a);
  });
  delete z.a;
});
/* A place you can pick: an airport (LHR), a whole city (c:London) or an area (a:eu) */
function expand(t){
  if(t[1]!==':')return [t];
  var k=t.slice(2);
  return t[0]==='c'?CITY[k].list.map(function(a){return a.c;}):AIRPORTS.filter(function(a){return a.area===k&&a.deal;}).map(function(a){return a.c;});
}
function known(t){return t[1]===':'?(t[0]==='c'?!!CITY[t.slice(2)]:AREAS.some(function(z){return 'a:'+z.id===t;})):/^[A-Z]{3}$/.test(t);}
function name(t){
  if(t[0]==='a'&&t[1]===':')return AREAS.find(function(z){return 'a:'+z.id===t;}).n;
  if(t[1]===':')return t.slice(2);
  if(!BY[t])return t;
  /* one airport of a city with several never reads like the whole city */
  var n=BY[t].n.replace(' '+t,'');return CITY[BY[t].city].list.length>1&&n===BY[t].city?n+' '+t:n;
}
/* the usual way to pick a city: all its airports together */
function cityToken(c){var l=CITY[c].list;return l.length>1?'c:'+c:l[0].c;}
function miles(a,b){return dist(BY[a],BY[b]);}

var AIRNAME={NH:'ANA',SQ:'Singapore Airlines',CX:'Cathay Pacific',BR:'EVA Air',JL:'Japan Airlines',UA:'United',DL:'Delta',AA:'American Airlines',AC:'Air Canada',LH:'Lufthansa',AF:'Air France',KL:'KLM',BA:'British Airways',TK:'Turkish Airlines',QR:'Qatar Airways',EK:'Emirates',EY:'Etihad',QF:'Qantas',AS:'Alaska Airlines',VS:'Virgin Atlantic',AV:'Avianca',LX:'Swiss',OS:'Austrian',SK:'SAS',AY:'Finnair',IB:'Iberia',NZ:'Air New Zealand',TG:'Thai Airways',KE:'Korean Air',OZ:'Asiana',CI:'China Airlines',HA:'Hawaiian',B6:'JetBlue',WN:'Southwest',F9:'Frontier',NK:'Spirit',G4:'Allegiant',SY:'Sun Country',WS:'WestJet',PD:'Porter',TS:'Air Transat',EI:'Aer Lingus',FI:'Icelandair',TP:'TAP Air Portugal',NI:'TAP Air Portugal',SN:'Brussels Airlines',LO:'LOT Polish',AZ:'ITA Airways',EN:'Air Dolomiti',EW:'Eurowings',VL:'Lufthansa City','4Y':'Discover',A3:'Aegean',UX:'Air Europa',OU:'Croatia Airlines',JU:'Air Serbia',RO:'TAROM',SV:'Saudia',GF:'Gulf Air',WY:'Oman Air',KU:'Kuwait Airways',RJ:'Royal Jordanian',ET:'Ethiopian',KQ:'Kenya Airways',SA:'South African',MS:'EgyptAir',AI:'Air India','6E':'IndiGo',UK:'Vistara',MH:'Malaysia Airlines',AK:'AirAsia',D7:'AirAsia X',GA:'Garuda',VN:'Vietnam Airlines',PR:'Philippine Airlines',VA:'Virgin Australia',JQ:'Jetstar',FJ:'Fiji Airways',TN:'Air Tahiti Nui',ZP:'Air Premia',ZG:'ZIPAIR',CA:'Air China',MU:'China Eastern',CZ:'China Southern',HU:'Hainan',JX:'Starlux',AM:'Aeromexico',Y4:'Volaris',VB:'Viva',CM:'Copa',LA:'LATAM',G3:'GOL',AD:'Azul',AR:'Aerolineas Argentinas',BW:'Caribbean Airlines',W6:'Wizz Air',U2:'easyJet',FR:'Ryanair',DE:'Condor',BT:'airBaltic',QK:'Air Canada',OO:'SkyWest',MQ:'Envoy','9K':'Cape Air',AT:'Royal Air Maroc',GK:'Jetstar','2L':'Helvetic',YU:'EuroAtlantic',RV:'Air Canada Rouge',ZH:'Shenzhen Airlines',WK:'Edelweiss',NQ:'AirJapan',HO:'Juneyao',LY:'El Al',VY:'Vueling'};

var PROG={
 aeroplan:{n:'Air Canada Aeroplan',m:1.0,t:.01}, united:{n:'United MileagePlus',m:1.15,t:.01},
 virgin:{n:'Virgin Atlantic Flying Club',m:1.0,t:.02}, ana:{n:'ANA Mileage Club',m:.95,t:.02},
 flyingblue:{n:'Flying Blue',m:1.05,t:.06}, avios:{n:'British Airways Avios',m:.9,t:.12},
 krisflyer:{n:'Singapore KrisFlyer',m:1.1,t:.01}, cathay:{n:'Cathay Asia Miles',m:.95,t:.02},
 lifemiles:{n:'Avianca LifeMiles',m:.9,t:.01}, turkish:{n:'Turkish Miles&Smiles',m:.85,t:.01},
 qatar:{n:'Qatar Privilege Club',m:1.0,t:.03}, emirates:{n:'Emirates Skywards',m:1.3,t:.06},
 etihad:{n:'Etihad Guest',m:1.0,t:.03}, qantas:{n:'Qantas Frequent Flyer',m:1.05,t:.08},
 delta:{n:'Delta SkyMiles',m:1.35,t:0}, aa:{n:'American AAdvantage',m:1.1,t:.01},
 jal:{n:'Japan Airlines Mileage Bank',m:.9,t:.02}, atmos:{n:'Alaska Atmos Rewards',m:1.0,t:.01},
 iberia:{n:'Iberia Plus',m:.9,t:.1}, eva:{n:'EVA Air Infinity MileageLands',m:.95,t:.01},
 jetblue:{n:'JetBlue TrueBlue'}, finnair:{n:'Finnair Plus'}, aeromexico:{n:'Aeromexico Rewards'}, copa:{n:'Copa ConnectMiles'},
 lufthansa:{n:'Lufthansa Miles & More'}, velocity:{n:'Virgin Australia Velocity'}, frontier:{n:'Frontier Miles'}, spirit:{n:'Free Spirit'},
 porter:{n:'Porter VIPorter'}, smiles:{n:'GOL Smiles'}, azul:{n:'Azul Fidelidade'}, ethiopian:{n:'Ethiopian ShebaMiles'},
 saudia:{n:'Saudia AlFursan'}, eurobonus:{n:'SAS EuroBonus'}
};
/* seats.aero's name for each program, where it differs from ours */
var SOURCE={virginatlantic:'virgin',singapore:'krisflyer',american:'aa',alaska:'atmos',british:'avios',connectmiles:'copa'};


/* Short names for buttons and sentences */
var PSHORT={aeroplan:'Aeroplan',united:'United',virgin:'Virgin Atlantic',ana:'ANA',flyingblue:'Flying Blue',avios:'British Airways',krisflyer:'Singapore Airlines',cathay:'Cathay Pacific',lifemiles:'LifeMiles',turkish:'Turkish Airlines',qatar:'Qatar Airways',emirates:'Emirates',etihad:'Etihad',qantas:'Qantas',delta:'Delta',aa:'American Airlines',jal:'Japan Airlines',atmos:'Alaska Airlines',iberia:'Iberia',eva:'EVA Air',jetblue:'JetBlue',finnair:'Finnair',aeromexico:'Aeromexico',copa:'Copa',lufthansa:'Lufthansa',velocity:'Virgin Australia',frontier:'Frontier',spirit:'Spirit',porter:'Porter',smiles:'GOL Smiles',azul:'Azul',ethiopian:'Ethiopian',saudia:'Saudia',eurobonus:'SAS'};

/* Bank points. step and min: how many points you can send at a time.
   t: full = sends points at the normal rate, part = worse rate, none = can't send on its own.
   Checked Dec 3, 2026. Bilt's minimum is 2,000 for its lowest status, so the app always assumes 2,000. */
var BANKS=[
 {id:'chase',name:'Chase',step:1000,min:1000,need:'a Sapphire or Ink Business Preferred card',cards:[
  {id:'csr',n:'Sapphire Reserve',t:'full'},{id:'csp',n:'Sapphire Preferred',t:'full'},
  {id:'csrb',n:'Sapphire Reserve for Business',t:'full'},{id:'cip',n:'Ink Business Preferred',t:'full'},
  {id:'cfu',n:'Freedom Unlimited',t:'none'},{id:'cff',n:'Freedom Flex',t:'none'},{id:'cfr',n:'Freedom Rise',t:'none'},
  {id:'cic',n:'Ink Business Cash',t:'none'},{id:'ciu',n:'Ink Business Unlimited',t:'none'}]},
 {id:'amex',name:'Amex',step:1000,min:1000,need:'a Membership Rewards card',cards:[
  {id:'apl',n:'Platinum',t:'full'},{id:'ago',n:'Gold',t:'full'},{id:'agr',n:'Green',t:'full'},
  {id:'aed',n:'EveryDay',t:'full'},{id:'aep',n:'EveryDay Preferred',t:'full'},
  {id:'abp',n:'Business Platinum',t:'full'},{id:'abg',n:'Business Gold',t:'full'},{id:'abr',n:'Business Green',t:'full'},
  {id:'abb',n:'Blue Business Plus',t:'full'}]},
 {id:'cap1',name:'Capital One',step:100,min:1000,need:'a Venture or Spark Miles card',cards:[
  {id:'ovx',n:'Venture X',t:'full'},{id:'oxb',n:'Venture X Business',t:'full'},{id:'ove',n:'Venture',t:'full'},
  {id:'ov1',n:'VentureOne',t:'full'},{id:'osm',n:'Spark Miles',t:'full'},
  {id:'osa',n:'Savor',t:'none'},{id:'oqs',n:'Quicksilver',t:'none'},{id:'osc',n:'Spark Cash',t:'none'}]},
 {id:'citi',name:'Citi',step:1000,min:1000,need:'a Strata Premier or Strata Elite card',cards:[
  {id:'tse',n:'Strata Elite',t:'full'},{id:'tsp',n:'Strata Premier',t:'full'},{id:'tpr',n:'Prestige',t:'full'},
  {id:'tst',n:'Strata',t:'part'},{id:'tdc',n:'Double Cash',t:'part'},{id:'tcc',n:'Custom Cash',t:'part'}]},
 {id:'bilt',name:'Bilt',step:1000,min:2000,need:'',open:true,cards:[]}
];
var BANK={}; BANKS.forEach(function(b){BANK[b.id]=b;});

/* bank -> program: miles received per point sent, before any limited-time bonus.
   Checked Dec 3, 2026 against AwardWallet's published tables. Citi ratios are for Strata Premier, Strata Elite and Prestige. */
var TRANSFERS={
 chase:{united:1,aeroplan:1,flyingblue:1,avios:1,virgin:1,krisflyer:1,cathay:1,qantas:1,iberia:1,jetblue:1},
 amex:{delta:1,aeroplan:1,ana:1,flyingblue:1,avios:1,virgin:1,krisflyer:1,cathay:.8,emirates:.8,qantas:1,lifemiles:1,qatar:1,iberia:1,jetblue:.8,aeromexico:1.6},
 cap1:{aeroplan:1,flyingblue:1,avios:1,virgin:1,krisflyer:1,emirates:.75,qatar:1,etihad:1,turkish:1,lifemiles:1,qantas:1,cathay:1,jal:.75,eva:.75,jetblue:.6,finnair:1,aeromexico:1},
 citi:{flyingblue:1,aa:1,lifemiles:1,cathay:1,emirates:.8,etihad:1,eva:1,jal:1,qantas:1,qatar:1,krisflyer:1,turkish:1,virgin:1,jetblue:1},
 bilt:{united:1,aeroplan:1,turkish:1,flyingblue:1,virgin:1,cathay:1,qatar:1,emirates:1,etihad:1,avios:1,atmos:1,iberia:1,jal:1,lifemiles:1,jetblue:1}
};

/* bank -> program: how long a transfer has been taking, in minutes. 0 is at once. A program not listed hasn't been measured, and the app says so.
   Averages measured by AwardWallet: awardwallet.com/mile-transfer-times, page dated Dec 4, 2026, read Dec 5, 2026. */
var TIMES_ON='Dec 2026';
var TIMES={
 chase:{united:0,aeroplan:47,flyingblue:0,avios:0,virgin:0,krisflyer:1440,iberia:0,jetblue:0},
 amex:{delta:0,aeroplan:0,ana:2880,flyingblue:0,avios:0,virgin:0,krisflyer:660,cathay:480,emirates:0,qantas:0,lifemiles:0,qatar:900,iberia:1440,jetblue:0,aeromexico:0},
 cap1:{aeroplan:0,flyingblue:0,avios:0,virgin:0,krisflyer:1080,emirates:0,etihad:0,turkish:0,lifemiles:0,qantas:1440,cathay:2880,jal:0,eva:1440,jetblue:120,finnair:0,aeromexico:0},
 citi:{flyingblue:0,lifemiles:0,cathay:0,etihad:60,eva:1440,jetblue:0,qantas:1440,qatar:1440,krisflyer:1200,turkish:1020,virgin:0},
 bilt:{turkish:8640,virgin:900,atmos:540}
};

/* limited-time transfer bonuses: extra miles on top of the ratio above, through the last day shown (here on this device).
   Checked Dec 4, 2026 on frequentmiler.com; LifeMiles and Aeroplan added Dec 6 from the card-deals page (Frequent Miler, The Points Guy, AwardWallet). Ended ones stop counting by themselves.
   An optional note is shown beside the bonus in How to pay (a catch that applies to it). Only airline programs the app searches can be here;
   Capital One to Copa (30%) is on the Cards page only: Copa isn't a program the app searches. Hotel bonuses are in HOTELBONUS below. */
var BONUS=[
 {bank:'chase',pid:'virgin',extra:.4,until:'2026-12-30'},
 {bank:'cap1',pid:'qatar',extra:.15,until:'2026-12-14'},
 {bank:'amex',pid:'lifemiles',extra:.1,until:'2026-12-16'},
 {bank:'chase',pid:'aeroplan',extra:.1,until:'2026-12-31',note:'Only for Chase Aeroplan card holders, and at least 50,000 points a transfer.'}
];

/* limited-time bonuses to a hotel program (how to pay a stay counts them through the last day, like BONUS does for airlines). Read Dec 6, 2026 (Frequent Miler, The Points Guy, AwardWallet). */
var HOTELBONUS=[
 {bank:'amex',prog:'marriott',extra:.35,until:'2026-12-10'}
];

/* bank -> hotel program: hotel points received per point sent. A number is for every card that can send points; an object is per card id, or per level (full, part).
   Read Dec 6, 2026 from blogs only (The Points Guy, UpgradedPoints, AwardWallet, ShopBack, Bilt's own site for its general 1 to 1): no bank's own page would load, so none of it is confirmed.
   Left out on purpose: a bank with no entry for a program doesn't send to it, as far as those blogs say. */
var HOTEL={
 chase:{hyatt:{csr:1,csrb:1,csp:.75,cip:.75},marriott:1,ihg:1,wyndham:1},
 amex:{hilton:2,marriott:1,choice:1},
 cap1:{choice:1,wyndham:1,iprefer:2},
 citi:{choice:{full:1.5,part:1.05},wyndham:{full:1,part:.7},iprefer:{full:2,part:1.4}},
 bilt:{hyatt:1,hilton:1,marriott:1,ihg:1,wyndham:1,iprefer:1}
};
/* a plain note shown with one bank's row for one program, where the sources disagree or a change is coming */
var HOTELNOTE={
 'chase|hyatt':'Sapphire Reserve sends 1 to 1. Sapphire Preferred and Ink Business Preferred send 4 to 3; sources disagree on when the Ink card changed.',
 'bilt|hyatt':'One blog says Bilt to Hyatt becomes 4 to 3 on Jan 1, 2027. Not checked.'
};

/* Card deals page: sign-up bonuses for the cards above and limited-time transfer bonuses, as sources said on the day read (on).
   Only from sources; nothing from memory. src: where it was read; one: only one site had it. Card offers: c (card id in BANKS), o (offer),
   s (spend and time), fee, end (last day, if a source gave one), n (a plain note), shut (not open to new applicants).
   Transfers: bank, to (program, as the source names it), pid (when the app knows it), x (extra, 0.35 is 35%), from (first day), end.
   Read Dec 6, 2026; notes and links in the shared notes folder, card-deals-research-2026-12-06.md. Not confirmed: banks change offers often. */
var D6='2026-12-06',TPG='The Points Guy',AW='AwardWallet',FM='Frequent Miler',OMAAT='One Mile at a Time';
var DEALS=[
 {c:'csr',o:'100,000 points',s:'$6,000 in the first 3 months',fee:'$795',src:'Chase'},
 {c:'csp',o:'75,000 points',s:'$5,000 in the first 3 months',fee:'$95',src:'Chase'},
 {c:'csrb',o:'200,000 points',s:'$30,000 in the first 6 months',fee:'$795',src:'Chase',n:'Chase shows 150,000 crossed out, so this is a raised offer. No end date given.'},
 {c:'cip',o:'100,000 points',s:'$8,000 in the first 3 months',fee:'$95',src:'Chase'},
 {c:'cfu',o:'$200 cash back',s:'$500 in the first 3 months',fee:'$0',src:'Chase'},
 {c:'cff',o:'$200 cash back',s:'$500 in the first 3 months',fee:'$0',src:'Chase'},
 {c:'cfr',o:'$25 statement credit',s:'Set up autopay in the first 3 months and keep it 90 days',fee:'$0',src:'Chase'},
 {c:'cic',o:'$750 cash back',s:'$6,000 in the first 3 months',fee:'$0',src:'Chase'},
 {c:'ciu',o:'$750 cash back',s:'$6,000 in the first 3 months',fee:'$0',src:'Chase'},
 {c:'apl',o:'As high as 175,000 points',s:'$12,000 in the first 6 months',fee:'$895',src:TPG+', '+AW+' and Doctor of Credit',n:'The offer varies by person. Amex’s page wouldn’t show it.'},
 {c:'ago',o:'As high as 100,000 points',s:'$8,000 in the first 6 months',fee:'$325',src:TPG+' and '+AW,n:'The offer varies by person.'},
 {c:'abp',o:'As high as 300,000 points',s:'$20,000 in the first 3 months',fee:'$895',src:TPG+' and '+AW,n:'Doctor of Credit says 200,000 is common and more is targeted.'},
 {c:'abg',o:'As high as 200,000 points',s:'$15,000 in the first 3 months',fee:'$375',src:TPG+' and '+AW,n:'The offer varies by person.'},
 {c:'abr',o:'15,000 points',s:'$3,000 in the first 3 months',fee:'$95',src:FM+' and '+AW},
 {c:'abb',o:'As high as 50,000 points',s:'$5,000 in the first 3 months',fee:'$0',src:OMAAT+' and Eye of the Flyer',n:'The offer varies and may be lower.'},
 {c:'ovx',o:'75,000 miles',s:'$4,000 in the first 3 months',fee:'$395',src:AW+', '+TPG+' and UpgradedPoints',n:'Capital One’s page showed no bonus, and these pages are some months old.'},
 {c:'oxb',o:'Up to 300,000 miles and a $1,000 travel credit',s:'150,000 after $40,000; the rest after $120,000 in all, in the first 4 months',fee:'$395',src:'Capital One',n:'Called limited time, with no end date.'},
 {c:'ove',o:'75,000 miles and a $300 Capital One Travel credit',s:'$4,000 in the first 3 months',fee:'$95',src:'Capital One',n:'Called limited time, with no end date.'},
 {c:'ov1',o:'20,000 miles',s:'$500 in the first 3 months',fee:'$0',src:'Capital One'},
 {c:'osm',o:'100,000 miles',s:'$10,000 in the first 3 months',fee:'$95',src:'Capital One',n:'Now called Venture Business.'},
 {c:'osa',o:'$200 cash',s:'$500 in the first 3 months',fee:'$0',src:'Capital One'},
 {c:'oqs',o:'$200 cash',s:'$500 in the first 3 months',fee:'$0',src:'Capital One'},
 {c:'osc',o:'$1,000 cash',s:'$10,000 in the first 3 months',fee:'$0 the first year, then $95',src:'Capital One',n:'Now called Spark 2% Cash.'},
 {c:'tse',o:'75,000 points',s:'$6,000 in the first 3 months',fee:'$595',src:TPG+' and '+OMAAT,n:'Citi’s page left the amount blank.'},
 {c:'tsp',o:'60,000 points',s:'$4,000 in the first 3 months',fee:'$95',src:TPG+' and '+OMAAT},
 {c:'tst',o:'20,000 points',s:'$1,000 in the first 3 months',fee:'$0',src:TPG+' and '+OMAAT},
 {c:'tdc',o:'$200 cash back',s:'$1,500 in the first 6 months',fee:'$0',src:AW+', '+TPG+' and Doctor of Credit',n:'Paid as 20,000 ThankYou points.'},
 {c:'agr',shut:1,src:FM+' and InsideFlyer'},{c:'aed',shut:1,src:'InsideFlyer and Doctor of Credit'},{c:'aep',shut:1,src:'InsideFlyer and Doctor of Credit'},
 {c:'tpr',shut:1,src:OMAAT+' and '+TPG},{c:'tcc',shut:1,src:'Citi'},
 {bank:'amex',to:'Marriott Bonvoy',prog:'marriott',x:.35,from:'2026-10-20',end:'2026-12-10',src:FM+', '+TPG+' and '+AW},
 {bank:'amex',to:'Avianca LifeMiles',pid:'lifemiles',x:.1,from:'2026-11-16',end:'2026-12-16',src:FM+', '+TPG+' and '+AW},
 {bank:'cap1',to:'Qatar Privilege Club',pid:'qatar',x:.15,from:'2026-11-15',end:'2026-12-14',src:FM+', '+TPG+' and '+AW},
 {bank:'cap1',to:'Copa ConnectMiles',x:.3,from:'2026-11-02',end:'2026-12-31',src:FM+', '+TPG+' and '+AW,n:'Copa isn’t in the app’s searches yet.'},
 {bank:'chase',to:'Virgin Atlantic Flying Club',pid:'virgin',x:.4,from:'2026-11-17',end:'2026-12-30',src:FM+', '+TPG+' and '+AW},
 {bank:'chase',to:'Air Canada Aeroplan',pid:'aeroplan',x:.1,end:'2026-12-31',src:TPG+' and '+AW,n:'Only for Chase Aeroplan card holders, at least 50,000 points a transfer. Air Canada’s page gives no end date.'}
];
DEALS.forEach(function(d){d.on=d.on||D6;});

/* How fresh each block of facts is. on: the day it was last checked against its sources. days: how long before the app calls it old.
   Change `on` only after really checking: see claude-skills/pointshogger-refresh. holds: where the facts live in this file. */
var FACTS={
 ratios:{n:'Transfer rates to airlines',on:'2026-12-03',days:30,src:'AwardWallet transfer tables',holds:'BANKS, TRANSFERS'},
 bonus:{n:'Limited-time transfer bonuses',on:'2026-12-06',days:7,src:'frequentmiler.com, thepointsguy.com, awardwallet.com',holds:'BONUS, HOTELBONUS'},
 times:{n:'How long transfers take',on:'2026-12-05',days:60,src:'AwardWallet mile transfer times',holds:'TIMES, TIMES_ON'},
 hotel:{n:'Transfer rates to hotels',on:'2026-12-06',days:30,src:'The Points Guy, UpgradedPoints, AwardWallet and Bilt, no bank page',holds:'HOTEL, HOTELNOTE'},
 deals:{n:'Card and transfer deals',on:'2026-12-06',days:14,src:'Chase and Capital One pages, The Points Guy, AwardWallet, Frequent Miler, Doctor of Credit and One Mile at a Time',holds:'DEALS'}
};

var AIRLINES={
 ASIA:[{n:'ANA',p:['aeroplan','ana','virgin']},{n:'Singapore Airlines',p:['krisflyer','aeroplan']},{n:'Cathay Pacific',p:['cathay']},{n:'EVA Air',p:['eva','lifemiles','aeroplan']},{n:'Japan Airlines',p:['jal','avios']}],
 OCE:[{n:'Qantas',p:['qantas']},{n:'Singapore Airlines',p:['krisflyer','aeroplan']}],
 EU:[{n:'Air France',p:['flyingblue','virgin']},{n:'British Airways',p:['avios']},{n:'Iberia',p:['iberia','avios']},{n:'Lufthansa',p:['aeroplan','lifemiles']},{n:'Turkish Airlines',p:['turkish','aeroplan']}],
 ME:[{n:'Qatar Airways',p:['qatar','avios']},{n:'Emirates',p:['emirates']},{n:'Etihad',p:['etihad','aa']}],
 LATAM:[{n:'Avianca',p:['lifemiles','aeroplan']},{n:'United',p:['united']},{n:'American Airlines',p:['aa','avios']}],
 NA:[{n:'United',p:['united','aeroplan']},{n:'Delta',p:['delta','virgin']},{n:'American Airlines',p:['aa','avios']},{n:'Alaska Airlines',p:['atmos']}]
};

var CABIN={economy:{cash:1,miles:1,p:.5,label:'Economy'},premium:{cash:1.9,miles:1.7,p:.25,label:'Premium economy'},
           business:{cash:4.4,miles:2.7,p:.22,label:'Business'},first:{cash:7.2,miles:4.2,p:.09,label:'First'}};

/* ---------- Sample flights ---------- */
function hash(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function rng(seed){var a=seed;return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function dist(a,b){var R=3959,r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLon=(b.lon-a.lon)*r;
  var x=Math.sin(dLat/2)*Math.sin(dLat/2)+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLon/2)*Math.sin(dLon/2);
  return 2*R*Math.asin(Math.sqrt(x));}
function r500(n){return Math.round(n/500)*500;}
function isoDates(s,e){var out=[],p=s.split('-'),d=new Date(Date.UTC(+p[0],+p[1]-1,+p[2])),q=e.split('-'),end=Date.UTC(+q[0],+q[1]-1,+q[2]);
  while(d.getTime()<=end){out.push(d.toISOString().slice(0,10));d=new Date(d.getTime()+864e5);}return out;}

/* asOf is the day you are looking. Seats come and go every 11 days or so, which gives tracked routes a history. */
function sampleSearch(q,asOf){
  var o=BY[q.from],any=q.to==='ANYWHERE',cab=CABIN[q.cabin],res=[];
  if(!o||(!any&&!BY[q.to]))return res;
  var targets=any?AIRPORTS.filter(function(a){return a.c!==o.c&&dist(o,a)>=1000;}):[BY[q.to]];
  var dates=isoDates(q.d1,q.d2),now=Math.floor(Date.parse(asOf)/864e5);
  targets.forEach(function(t){
    var d=dist(o,t),reg=t.r!=='NA'?t.r:o.r,air=AIRLINES[reg];
    dates.forEach(function(day){
      var base=o.c+t.c+day+q.cabin,r=rng(hash(base+Math.floor((now+hash(base)%11)/11)));
      if(r()>cab.p)return;
      var a=air[Math.floor(r()*air.length)];
      var stops=d>6500?(r()<.55?1:0):(d>3500?(r()<.2?1:0):0);
      var cash=Math.round((120+.07*d)*cab.cash*(.85+.35*r())*(stops?.92:1));
      var opts=a.p.map(function(pid){
        var pr=PROG[pid],miles=r500((7500+3*d)*cab.miles*pr.m*(.85+.4*r())),taxes=Math.round(6+pr.t*cash);
        return {pid:pid,miles:miles,taxes:taxes,cur:'USD'};
      });
      res.push({o:o.c,d:t.c,date:day,airline:a.n,stops:stops,hrs:d/520+.9+stops*2.5,cash:cash,seats:1+Math.floor(r()*4),opts:opts});
    });
  });
  return res;
}

var api={AREAS:AREAS,AIRPORTS:AIRPORTS,BY:BY,CITY:CITY,SOURCE:SOURCE,expand:expand,known:known,name:name,cityToken:cityToken,miles:miles,dist:dist,AIRNAME:AIRNAME,PROG:PROG,PSHORT:PSHORT,BANKS:BANKS,BANK:BANK,TRANSFERS:TRANSFERS,TIMES:TIMES,TIMES_ON:TIMES_ON,BONUS:BONUS,HOTELBONUS:HOTELBONUS,HOTEL:HOTEL,HOTELNOTE:HOTELNOTE,DEALS:DEALS,FACTS:FACTS,CABIN:CABIN,isoDates:isoDates,sampleSearch:sampleSearch};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PointsHoggerData=api;
})(this);
