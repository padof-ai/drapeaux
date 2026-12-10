// Liste des pays : code ISO ; nom ; capitale ; continent ; niveau (1 facile, 2 moyen, 3 difficile)
// Pour changer un pays de niveau, il suffit de modifier le dernier chiffre de sa ligne.
const RAW = `
fr;France;Paris;Europe;1
be;Belgique;Bruxelles;Europe;1
ch;Suisse;Berne;Europe;1
de;Allemagne;Berlin;Europe;1
it;Italie;Rome;Europe;1
es;Espagne;Madrid;Europe;1
pt;Portugal;Lisbonne;Europe;1
gb;Royaume-Uni;Londres;Europe;1
ie;Irlande;Dublin;Europe;1
nl;Pays-Bas;Amsterdam;Europe;1
se;Suède;Stockholm;Europe;1
no;Norvège;Oslo;Europe;1
dk;Danemark;Copenhague;Europe;1
fi;Finlande;Helsinki;Europe;1
pl;Pologne;Varsovie;Europe;1
gr;Grèce;Athènes;Europe;1
at;Autriche;Vienne;Europe;1
ua;Ukraine;Kiev;Europe;1
ru;Russie;Moscou;Europe et Asie;1
hr;Croatie;Zagreb;Europe;1
us;États-Unis;Washington;Amérique du Nord;1
ca;Canada;Ottawa;Amérique du Nord;1
mx;Mexique;Mexico;Amérique du Nord;1
jm;Jamaïque;Kingston;Amérique du Nord;1
cu;Cuba;La Havane;Amérique du Nord;1
br;Brésil;Brasilia;Amérique du Sud;1
ar;Argentine;Buenos Aires;Amérique du Sud;1
cl;Chili;Santiago;Amérique du Sud;1
jp;Japon;Tokyo;Asie;1
cn;Chine;Pékin;Asie;1
kr;Corée du Sud;Séoul;Asie;1
in;Inde;New Delhi;Asie;1
vn;Viêt Nam;Hanoï;Asie;1
tr;Turquie;Ankara;Europe et Asie;1
il;Israël;;Asie;1
lb;Liban;Beyrouth;Asie;1
sa;Arabie saoudite;Riyad;Asie;1
ma;Maroc;Rabat;Afrique;1
dz;Algérie;Alger;Afrique;1
tn;Tunisie;Tunis;Afrique;1
eg;Égypte;Le Caire;Afrique;1
sn;Sénégal;Dakar;Afrique;1
ci;Côte d’Ivoire;Yamoussoukro;Afrique;1
cm;Cameroun;Yaoundé;Afrique;1
za;Afrique du Sud;Pretoria (administrative);Afrique;1
au;Australie;Canberra;Océanie;1
nz;Nouvelle-Zélande;Wellington;Océanie;1
is;Islande;Reykjavik;Europe;2
lu;Luxembourg;Luxembourg;Europe;2
mc;Monaco;Monaco;Europe;2
va;Vatican;Cité du Vatican;Europe;2
ro;Roumanie;Bucarest;Europe;2
bg;Bulgarie;Sofia;Europe;2
hu;Hongrie;Budapest;Europe;2
cz;Tchéquie;Prague;Europe;2
sk;Slovaquie;Bratislava;Europe;2
si;Slovénie;Ljubljana;Europe;2
rs;Serbie;Belgrade;Europe;2
al;Albanie;Tirana;Europe;2
ee;Estonie;Tallinn;Europe;2
lv;Lettonie;Riga;Europe;2
lt;Lituanie;Vilnius;Europe;2
cy;Chypre;Nicosie;Europe et Asie;2
mt;Malte;La Valette;Europe;2
ba;Bosnie-Herzégovine;Sarajevo;Europe;2
mk;Macédoine du Nord;Skopje;Europe;2
ge;Géorgie;Tbilissi;Europe et Asie;2
co;Colombie;Bogota;Amérique du Sud;2
pe;Pérou;Lima;Amérique du Sud;2
ve;Venezuela;Caracas;Amérique du Sud;2
uy;Uruguay;Montevideo;Amérique du Sud;2
ec;Équateur;Quito;Amérique du Sud;2
bo;Bolivie;Sucre;Amérique du Sud;2
py;Paraguay;Asuncion;Amérique du Sud;2
pa;Panama;Panama;Amérique du Nord;2
cr;Costa Rica;San José;Amérique du Nord;2
do;République dominicaine;Saint-Domingue;Amérique du Nord;2
ht;Haïti;Port-au-Prince;Amérique du Nord;2
bs;Bahamas;Nassau;Amérique du Nord;2
th;Thaïlande;Bangkok;Asie;2
id;Indonésie;Jakarta;Asie;2
my;Malaisie;Kuala Lumpur;Asie;2
sg;Singapour;Singapour;Asie;2
ph;Philippines;Manille;Asie;2
kh;Cambodge;Phnom Penh;Asie;2
la;Laos;Vientiane;Asie;2
np;Népal;Katmandou;Asie;2
lk;Sri Lanka;Colombo (économique);Asie;2
pk;Pakistan;Islamabad;Asie;2
bd;Bangladesh;Dacca;Asie;2
kp;Corée du Nord;Pyongyang;Asie;2
mn;Mongolie;Oulan-Bator;Asie;2
kz;Kazakhstan;Astana;Europe et Asie;2
ir;Iran;Téhéran;Asie;2
iq;Irak;Bagdad;Asie;2
qa;Qatar;Doha;Asie;2
ae;Émirats arabes unis;Abou Dabi;Asie;2
jo;Jordanie;Amman;Asie;2
ps;Palestine;;Asie;2
ml;Mali;Bamako;Afrique;2
gn;Guinée;Conakry;Afrique;2
ng;Nigeria;Abuja;Afrique;2
gh;Ghana;Accra;Afrique;2
ke;Kenya;Nairobi;Afrique;2
et;Éthiopie;Addis-Abeba;Afrique;2
mg;Madagascar;Antananarivo;Afrique;2
cd;République démocratique du Congo;Kinshasa;Afrique;2
cg;République du Congo;Brazzaville;Afrique;2
ga;Gabon;Libreville;Afrique;2
ly;Libye;Tripoli;Afrique;2
ao;Angola;Luanda;Afrique;2
rw;Rwanda;Kigali;Afrique;2
cv;Cap-Vert;Praia;Afrique;2
mu;Maurice;Port-Louis;Afrique;2
fj;Fidji;Suva;Océanie;2
ad;Andorre;Andorre-la-Vieille;Europe;3
li;Liechtenstein;Vaduz;Europe;3
sm;Saint-Marin;Saint-Marin;Europe;3
md;Moldavie;Chisinau;Europe;3
by;Biélorussie;Minsk;Europe;3
me;Monténégro;Podgorica;Europe;3
am;Arménie;Erevan;Asie;3
az;Azerbaïdjan;Bakou;Europe et Asie;3
uz;Ouzbékistan;Tachkent;Asie;3
tm;Turkménistan;Achgabat;Asie;3
kg;Kirghizistan;Bichkek;Asie;3
tj;Tadjikistan;Douchanbé;Asie;3
bt;Bhoutan;Thimphou;Asie;3
mm;Birmanie;Naypyidaw;Asie;3
bn;Brunei;Bandar Seri Begawan;Asie;3
tl;Timor oriental;Dili;Asie;3
mv;Maldives;Malé;Asie;3
bh;Bahreïn;Manama;Asie;3
kw;Koweït;Koweït;Asie;3
om;Oman;Mascate;Asie;3
ye;Yémen;Sanaa;Asie;3
bf;Burkina Faso;Ouagadougou;Afrique;3
bj;Bénin;Porto-Novo;Afrique;3
tg;Togo;Lomé;Afrique;3
ne;Niger;Niamey;Afrique;3
td;Tchad;N’Djamena;Afrique;3
mr;Mauritanie;Nouakchott;Afrique;3
gm;Gambie;Banjul;Afrique;3
gw;Guinée-Bissau;Bissau;Afrique;3
gq;Guinée équatoriale;Malabo;Afrique;3
sl;Sierra Leone;Freetown;Afrique;3
lr;Liberia;Monrovia;Afrique;3
st;Sao Tomé-et-Principe;São Tomé;Afrique;3
cf;République centrafricaine;Bangui;Afrique;3
ss;Soudan du Sud;Djouba;Afrique;3
sd;Soudan;Khartoum;Afrique;3
er;Érythrée;Asmara;Afrique;3
dj;Djibouti;Djibouti;Afrique;3
so;Somalie;Mogadiscio;Afrique;3
ug;Ouganda;Kampala;Afrique;3
bi;Burundi;Gitega;Afrique;3
tz;Tanzanie;Dodoma;Afrique;3
mw;Malawi;Lilongwe;Afrique;3
zm;Zambie;Lusaka;Afrique;3
zw;Zimbabwe;Harare;Afrique;3
mz;Mozambique;Maputo;Afrique;3
na;Namibie;Windhoek;Afrique;3
bw;Botswana;Gaborone;Afrique;3
ls;Lesotho;Maseru;Afrique;3
sz;Eswatini;Mbabane;Afrique;3
km;Comores;Moroni;Afrique;3
sc;Seychelles;Victoria;Afrique;3
gt;Guatemala;Guatemala;Amérique du Nord;3
bz;Belize;Belmopan;Amérique du Nord;3
hn;Honduras;Tegucigalpa;Amérique du Nord;3
sv;Salvador;San Salvador;Amérique du Nord;3
ni;Nicaragua;Managua;Amérique du Nord;3
tt;Trinité-et-Tobago;Port-d’Espagne;Amérique du Nord;3
bb;Barbade;Bridgetown;Amérique du Nord;3
lc;Sainte-Lucie;Castries;Amérique du Nord;3
vc;Saint-Vincent-et-les-Grenadines;Kingstown;Amérique du Nord;3
gd;Grenade;Saint-Georges;Amérique du Nord;3
ag;Antigua-et-Barbuda;Saint John’s;Amérique du Nord;3
dm;Dominique;Roseau;Amérique du Nord;3
kn;Saint-Christophe-et-Niévès;Basseterre;Amérique du Nord;3
gy;Guyana;Georgetown;Amérique du Sud;3
sr;Suriname;Paramaribo;Amérique du Sud;3
pg;Papouasie-Nouvelle-Guinée;Port Moresby;Océanie;3
sb;Îles Salomon;Honiara;Océanie;3
vu;Vanuatu;Port-Vila;Océanie;3
ws;Samoa;Apia;Océanie;3
to;Tonga;Nuku’alofa;Océanie;3
tv;Tuvalu;Funafuti;Océanie;3
ki;Kiribati;Tarawa-Sud;Océanie;3
nr;Nauru;Yaren (de facto);Océanie;3
pw;Palaos;Ngerulmud;Océanie;3
mh;Îles Marshall;Majuro;Océanie;3
fm;Micronésie;Palikir;Océanie;3
`;

const COUNTRIES = RAW.trim().split('\n').map((line) => {
  const [code, name, capital, continent, level] = line.split(';');
  return { code, name, capital, continent, level: Number(level) };
});

// Drapeaux (presque) identiques : jamais proposés ensemble, la question serait injuste.
const TWINS = [['ro', 'td'], ['id', 'mc']];

// Drapeaux qui se ressemblent : utilisés comme pièges au niveau difficile.
const LOOKALIKES = [
  'ro td ad md', 'id mc pl sg', 'nl lu hr py', 'ie ci in ne', 'it mx hu bg',
  'ru si sk rs', 'no is dk fi se', 'au nz fj tv', 'co ec ve', 'ml gn sn cm',
  'bj gh bf gw st tg', 'eg iq ye sd', 'jo ps kw ae sd', 'lr us my', 'tr tn pk az mv',
  'qa bh lv', 'jp bd pw', 'hn sv ni gt ar', 'be de td ug', 'at lv pe pl', 'ge ch to dk',
  'ga sl gm uz', 'tj hu ir', 'ke mw ss', 'lt mm bo et gn', 'la th cr kp', 'na tz kn cg',
  'zm mz ag', 'cf km mu sc', 'by tm kz kg', 'am az co lt', 'er dj so', 'gy vu za',
  'bb vc lc', 'mh nr fm', 'ws tl sb pg', 'gq ls mz', 'li ht', 'sm bw', 'dm gd mr', 'cv ki',
  'zw ug tg', 'om bi', 'bz kh', 'bt lk me al', 'sz ke ls', 'sr tg gm', 'bn va', 'tt kn',
].map((g) => g.split(' '));

module.exports = { COUNTRIES, TWINS, LOOKALIKES };
