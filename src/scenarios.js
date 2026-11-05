/* =====================================================================
   scenarios: the drawn networks, as data. L1 to L4 (the practice
   levels, numbered by the code), the routing exercises handout (fixed
   networks, FPX codes) and any scenario added since. levels.js reads
   it; the field reference is in its header.

   Written by the Scenario Builder (index.html#edit): edit there and
   Download, then put the file in place of this one. A practice
   level's LANs, devices, interfaces and prefix choices decide what
   every one of its codes opens, so changing them changes networks
   already handed out; moving things on the canvas does not.
   ===================================================================== */
window.FlightPath = window.FlightPath || {};
window.FlightPath.SCENARIOS = {
  "version": 1,
  "practice": [
    {
      "id": 1,
      "name": "Basic",
      "short": "L1 Basic",
      "blurb": "An edge router, an inner router and one LAN: the BASIC drawing.",
      "wan": [25,26,27,28],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,70,430,180],"info":[535,140]},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[370,285,440,185],"info":[575,350],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN3","kind":"lan","color":"green","box":[375,505,500,230],"info":[630,555],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":270,"nameAt":[-8,6,"start"],"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[12,-53,"start"]},{"name":"eth1","lan":"LAN4","role":"gw","labelAt":[11,38,"start"]}]},
        {"id":"R2","type":"router","name":"R2","x":400,"y":490,"nameAt":[13,8,"end"],"ifaces":[{"name":"eth0","lan":"LAN4","role":"peer","labelAt":[9,-47,"start"]},{"name":"eth5","lan":"LAN3","role":"gw","labelAt":[24,35,"start"]}]},
        {"id":"PC3","type":"client","name":"PC3","x":480,"y":630,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp","labelAt":[25,-23,"end"]}]}
      ]
    },
    {
      "id": 2,
      "name": "Two LANs",
      "short": "L2 Two LANs",
      "blurb": "The BASIC network plus a LAN on the edge router.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,70,430,180],"info":[535,120]},
        {"id":"LAN1","kind":"lan","color":"purple","box":[-50,205,430,185],"info":[-35,362],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[370,305,430,150],"info":[540,380],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN3","kind":"lan","color":"green","box":[375,500,425,230],"info":[535,585],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":270,"nameAt":[-7,5,"start"],"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[9,-51,"start"]},{"name":"eth6","lan":"LAN1","role":"gw","labelAt":[-35,-22,"end"]},{"name":"eth1","lan":"LAN2","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":400,"y":490,"nameAt":[11,5,"end"],"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth7","lan":"LAN3","role":"gw","labelAt":[32,47,"start"]}]},
        {"id":"PC1","type":"client","name":"PC1","x":105,"y":270,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":445,"y":660,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]}
      ]
    },
    {
      "id": 3,
      "name": "Three LANs",
      "short": "L3 Three LANs",
      "blurb": "Exercise 1: a LAN on the edge router and two on the inner router.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,70,430,165],"info":[540,120]},
        {"id":"LAN1","kind":"lan","color":"blue","box":[30,205,350,150],"info":[45,327],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[370,305,435,165],"info":[520,375],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN2","kind":"lan","color":"purple","box":[30,490,355,305],"info":[45,767],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN3","kind":"lan","color":"green","box":[425,480,345,325],"info":[445,765],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":270,"nameAt":[-11,6,"start"],"ifaces":[{"name":"eth0","lan":"WAN","role":"wan"},{"name":"eth6","lan":"LAN1","role":"gw"},{"name":"eth1","lan":"LAN4","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":400,"y":490,"nameAt":[12,7,"end"],"ifaces":[{"name":"eth0","lan":"LAN4","role":"peer"},{"name":"eth4","lan":"LAN2","role":"gw","labelAt":[-46,28,"end"]},{"name":"eth5","lan":"LAN3","role":"gw","labelAt":[36,17,"start"]}]},
        {"id":"PC1","type":"client","name":"PC1","x":150,"y":260,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC2","type":"client","name":"PC2","x":165,"y":635,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN2","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":570,"y":635,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]}
      ]
    },
    {
      "id": 4,
      "name": "Three Routers",
      "short": "L4 Three Routers",
      "blurb": "Exercise 4: a third router below the second, four LANs and two interconnects.",
      "wan": [28,29,30],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,90,430,145],"info":[790,140],"namePos":"top-right","infoAlign":"right"},
        {"id":"LAN1","kind":"lan","color":"purple","box":[30,205,350,150],"info":[45,327],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[370,305,430,150],"info":[785,375],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN4","kind":"lan","color":"orange","box":[30,425,350,162],"info":[45,557],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN3","kind":"lan","color":"green","box":[430,462,370,125],"info":[575,560],"sizes":[24,25,26]},
        {"id":"LAN5","kind":"transit","color":"blue","box":[370,595,430,140],"info":[785,660],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN6","kind":"lan","color":"gray","box":[30,715,350,150],"info":[45,837],"sizes":[24,25,26],"nameLeft":true}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":270,"namePos":"center","ifaces":[{"name":"eth0","lan":"WAN","role":"wan"},{"name":"eth6","lan":"LAN1","role":"gw"},{"name":"eth1","lan":"LAN2","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":400,"y":490,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth5","lan":"LAN4","role":"gw"},{"name":"eth7","lan":"LAN3","role":"gw"},{"name":"eth2","lan":"LAN5","role":"gw","labelDy":112}]},
        {"id":"R3","type":"router","name":"R3","x":400,"y":770,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN5","role":"peer"},{"name":"eth4","lan":"LAN6","role":"gw"}]},
        {"id":"PC1","type":"client","name":"PC1","x":150,"y":260,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC4","type":"client","name":"PC4","x":150,"y":488,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN4","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":650,"y":492,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]},
        {"id":"PC6","type":"client","name":"PC6","x":150,"y":770,"color":"yellow","ifaces":[{"name":"eth0","lan":"LAN6","role":"dhcp"}]}
      ]
    },
    {
      "id": 5,
      "name": "Many Routers",
      "short": "L5 Many Routers",
      "blurb": "Nine routers in three rows, linked across and down, with five PCs and two servers: loops everywhere, so most LANs have more than one way in.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[1250,90,430,190],"info":[1310,155]},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[660,365,580,460],"info":[675,425],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[1250,620,340,170],"info":[1290,705],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN3","kind":"transit","color":"yellow","box":[1310,370,605,225],"info":[1675,435],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[675,835,570,150],"info":[695,955],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[285,75,"middle"]},
        {"id":"LAN5","kind":"transit","color":"yellow","box":[1315,835,570,150],"info":[1335,955],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[285,75,"middle"]},
        {"id":"LAN6","kind":"transit","color":"yellow","box":[-10,915,605,400],"info":[5,975],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN7","kind":"transit","color":"yellow","box":[610,1020,370,230],"info":[660,1140],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN8","kind":"transit","color":"yellow","box":[1250,1020,370,230],"info":[1300,1140],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN9","kind":"transit","color":"yellow","box":[1635,995,370,330],"info":[1655,1150],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN10","kind":"transit","color":"yellow","box":[2025,895,615,425],"info":[2370,975],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN11","kind":"transit","color":"yellow","box":[35,1335,570,150],"info":[55,1455],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[285,75,"middle"]},
        {"id":"LAN12","kind":"transit","color":"yellow","box":[675,1335,570,150],"info":[695,1455],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[285,75,"middle"]},
        {"id":"LAN13","kind":"transit","color":"yellow","box":[1315,1335,570,150],"info":[1335,1455],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[285,75,"middle"]},
        {"id":"LAN14","kind":"transit","color":"yellow","box":[1955,1335,570,150],"info":[1975,1455],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[285,75,"middle"]},
        {"id":"LAN15","kind":"lan","color":"purple","box":[-170,1510,340,200],"info":[-155,1678],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN16","kind":"lan","color":"green","box":[470,1510,340,200],"info":[485,1678],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN17","kind":"lan","color":"orange","box":[1110,1510,340,200],"info":[1125,1678],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN18","kind":"lan","color":"blue","box":[1750,1510,340,200],"info":[1765,1678],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN19","kind":"lan","color":"purple","box":[2390,1510,340,200],"info":[2405,1678],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN20","kind":"lan","color":"orange","box":[170,560,455,310],"info":[185,625],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN21","kind":"lan","color":"gray","box":[1935,565,470,300],"info":[2135,625],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":1280,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":1280,"y":330,"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[10,-90,"start"]},{"name":"eth1","lan":"LAN1","role":"gw","labelAt":[-79,75,"end"]},{"name":"eth2","lan":"LAN2","role":"gw","labelAt":[10,310,"start"]},{"name":"eth3","lan":"LAN3","role":"gw","labelAt":[42,57,"start"]}]},
        {"id":"R2","type":"router","name":"R2","x":640,"y":880,"ifaces":[{"name":"eth0","lan":"LAN1","role":"peer","labelAt":[85,-99,"start"]},{"name":"eth1","lan":"LAN6","role":"gw","labelAt":[-79,62,"end"]},{"name":"eth2","lan":"LAN7","role":"gw","labelAt":[10,160,"start"]},{"name":"eth3","lan":"LAN4","role":"gw","labelAt":[70,-26,"start"]},{"name":"eth4","lan":"LAN20","role":"gw","labelAt":[-35,-37,"end"]}]},
        {"id":"R3","type":"router","name":"R3","x":1280,"y":880,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer","labelAt":[10,-122,"start"]},{"name":"eth1","lan":"LAN4","role":"link"},{"name":"eth2","lan":"LAN8","role":"gw","labelAt":[10,160,"start"]},{"name":"eth3","lan":"LAN5","role":"gw"}]},
        {"id":"R4","type":"router","name":"R4","x":1920,"y":880,"ifaces":[{"name":"eth0","lan":"LAN3","role":"peer","labelAt":[-304,-316,"end"]},{"name":"eth1","lan":"LAN5","role":"link","labelAt":[-70,-26,"end"]},{"name":"eth2","lan":"LAN9","role":"gw","labelAt":[33,136,"end"]},{"name":"eth3","lan":"LAN10","role":"gw","labelAt":[120,84,"start"]},{"name":"eth4","lan":"LAN21","role":"gw","labelAt":[43,-40,"start"]}]},
        {"id":"R5","type":"router","name":"R5","x":0,"y":1380,"ifaces":[{"name":"eth0","lan":"LAN6","role":"peer","labelAt":[93,-94,"end"]},{"name":"eth2","lan":"LAN15","role":"gw","labelAt":[10,150,"start"]},{"name":"eth3","lan":"LAN11","role":"gw","labelAt":[80,-26,"start"]}]},
        {"id":"R6","type":"router","name":"R6","x":640,"y":1380,"ifaces":[{"name":"eth0","lan":"LAN7","role":"peer","labelAt":[10,-150,"start"]},{"name":"eth1","lan":"LAN11","role":"link"},{"name":"eth2","lan":"LAN16","role":"gw","labelAt":[10,150,"start"]},{"name":"eth3","lan":"LAN12","role":"gw"}]},
        {"id":"R7","type":"router","name":"R7","x":1280,"y":1380,"ifaces":[{"name":"eth0","lan":"LAN8","role":"peer","labelAt":[10,-150,"start"]},{"name":"eth1","lan":"LAN12","role":"link"},{"name":"eth2","lan":"LAN17","role":"gw","labelAt":[10,150,"start"]},{"name":"eth3","lan":"LAN13","role":"gw"}]},
        {"id":"R8","type":"router","name":"R8","x":1920,"y":1380,"ifaces":[{"name":"eth0","lan":"LAN9","role":"peer","labelAt":[-50,-80,"start"]},{"name":"eth1","lan":"LAN13","role":"link"},{"name":"eth2","lan":"LAN18","role":"gw","labelAt":[10,150,"start"]},{"name":"eth3","lan":"LAN14","role":"gw"}]},
        {"id":"R9","type":"router","name":"R9","x":2560,"y":1380,"ifaces":[{"name":"eth0","lan":"LAN10","role":"peer","labelAt":[-155,-91,"start"]},{"name":"eth1","lan":"LAN14","role":"link","labelAt":[-80,-26,"end"]},{"name":"eth2","lan":"LAN19","role":"gw","labelAt":[10,150,"start"]}]},
        {"id":"PC1","type":"client","name":"PC1","x":0,"y":1600,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN15","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC2","type":"client","name":"PC2","x":640,"y":1600,"color":"green","ifaces":[{"name":"eth0","lan":"LAN16","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC3","type":"client","name":"PC3","x":1280,"y":1600,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN17","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC4","type":"client","name":"PC4","x":1920,"y":1600,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN18","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC5","type":"client","name":"PC5","x":2560,"y":1600,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN19","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"SRV1","type":"client","name":"SRV1","x":425,"y":735,"color":"blue","icon":"server","ifaces":[{"name":"eth0","lan":"LAN20","role":"dhcp","labelAt":[36,-20,"start"]}]},
        {"id":"SRV2","type":"client","name":"SRV2","x":2115,"y":705,"color":"blue","icon":"server","ifaces":[{"name":"eth0","lan":"LAN21","role":"dhcp","labelAt":[-36,-20,"end"]}]}
      ]
    },
    {
      "id": 9,
      "name": "Star",
      "short": "Star Topology",
      "badge": "Star",
      "group": "Topologies",
      "blurb": "A hub and three spokes: the edge router in the middle, a router and a LAN at the end of each spoke.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[730,70,435,210],"info":[1150,140],"infoAlign":"right"},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[335,285,390,150],"info":[535,400],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[195,75,"middle"],"infoAlign":"center"},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[795,285,390,150],"info":[995,395],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[195,75,"middle"],"infoAlign":"center"},
        {"id":"LAN3","kind":"transit","color":"yellow","box":[730,455,455,225],"info":[1180,530],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN4","kind":"lan","color":"purple","box":[-75,280,350,150],"info":[-60,402],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN5","kind":"lan","color":"blue","box":[1250,305,370,155],"info":[1610,430],"sizes":[24,25,26],"infoAlign":"right"},
        {"id":"LAN6","kind":"lan","color":"green","box":[715,720,395,190],"info":[735,870],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":760,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":760,"y":330,"namePos":"center","ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[10,-90,"start"]},{"name":"eth6","lan":"LAN1","role":"gw"},{"name":"eth4","lan":"LAN2","role":"gw"},{"name":"eth1","lan":"LAN3","role":"gw","labelAt":[10,185,"start"]}]},
        {"id":"R2","type":"router","name":"R2","x":300,"y":330,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN1","role":"peer"},{"name":"eth1","lan":"LAN4","role":"gw"}]},
        {"id":"R4","type":"router","name":"R4","x":1220,"y":330,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth1","lan":"LAN5","role":"gw"}]},
        {"id":"R3","type":"router","name":"R3","x":760,"y":700,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN3","role":"peer","labelAt":[11,-61,"start"]},{"name":"eth1","lan":"LAN6","role":"gw"}]},
        {"id":"PC4","type":"client","name":"PC4","x":45,"y":335,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN4","role":"dhcp"}]},
        {"id":"PC5","type":"client","name":"PC5","x":1470,"y":340,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN5","role":"dhcp"}]},
        {"id":"PC6","type":"client","name":"PC6","x":805,"y":810,"color":"green","ifaces":[{"name":"eth0","lan":"LAN6","role":"dhcp"}]}
      ]
    },
    {
      "id": 10,
      "name": "Bus",
      "short": "Bus Topology",
      "badge": "Bus",
      "group": "Topologies",
      "blurb": "One shared LAN with four routers on it: the gateway and three below it, each with a LAN of its own.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,90,430,145],"info":[430,155]},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[370,305,430,170],"info":[430,375],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN2","kind":"transit","color":"orange","box":[345,485,1290,150],"info":[470,590],"sizes":[24,25,26,27,28],"title":"Bus","nameAt":[255,23,"middle"]},
        {"id":"LAN3","kind":"lan","color":"green","box":[630,670,340,200],"info":[645,838],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN4","kind":"lan","color":"purple","box":[1030,670,340,200],"info":[1045,838],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN5","kind":"lan","color":"blue","box":[1430,670,340,200],"info":[1445,838],"sizes":[24,25,26],"nameLeft":true}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":270,"ifaces":[{"name":"eth0","lan":"WAN","role":"wan"},{"name":"eth1","lan":"LAN1","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":400,"y":540,"ifaces":[{"name":"eth0","lan":"LAN1","role":"peer","labelDy":95},{"name":"eth1","lan":"LAN2","role":"gw"}]},
        {"id":"R3","type":"router","name":"R3","x":800,"y":540,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth1","lan":"LAN3","role":"gw","labelAt":[10,150,"start"]}]},
        {"id":"R4","type":"router","name":"R4","x":1200,"y":540,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth1","lan":"LAN4","role":"gw","labelAt":[10,150,"start"]}]},
        {"id":"R5","type":"router","name":"R5","x":1600,"y":540,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth1","lan":"LAN5","role":"gw","labelAt":[10,150,"start"]}]},
        {"id":"PC3","type":"client","name":"PC3","x":800,"y":760,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC4","type":"client","name":"PC4","x":1200,"y":760,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN4","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC5","type":"client","name":"PC5","x":1600,"y":760,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN5","role":"dhcp","labelAt":[-38,-36,"end"]}]}
      ]
    },
    {
      "id": 11,
      "name": "Ring",
      "short": "Ring Topology",
      "badge": "Ring",
      "group": "Topologies",
      "blurb": "Four routers in a ring: two ways round to every LAN, and a loop if the routes disagree.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,90,430,190],"info":[430,155]},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[435,285,650,150],"info":[455,405],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[780,470,370,260],"info":[795,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[370,470,370,260],"info":[420,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN3","kind":"transit","color":"yellow","box":[435,815,650,150],"info":[455,935],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN5","kind":"lan","color":"purple","box":[30,265,350,150],"info":[45,387],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN6","kind":"lan","color":"blue","box":[1150,305,370,155],"info":[1170,420],"sizes":[24,25,26]},
        {"id":"LAN7","kind":"lan","color":"green","box":[1150,835,370,155],"info":[1170,950],"sizes":[24,25,26]},
        {"id":"LAN8","kind":"lan","color":"orange","box":[30,795,350,150],"info":[45,917],"sizes":[24,25,26],"nameLeft":true}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":330,"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[10,-90,"start"]},{"name":"eth1","lan":"LAN1","role":"gw"},{"name":"eth2","lan":"LAN4","role":"gw","labelAt":[10,160,"start"]},{"name":"eth6","lan":"LAN5","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":1120,"y":330,"ifaces":[{"name":"eth0","lan":"LAN1","role":"peer"},{"name":"eth2","lan":"LAN2","role":"gw","labelAt":[-10,160,"end"]},{"name":"eth7","lan":"LAN6","role":"gw"}]},
        {"id":"R3","type":"router","name":"R3","x":1120,"y":860,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer","labelAt":[-10,-150,"end"]},{"name":"eth1","lan":"LAN3","role":"link"},{"name":"eth7","lan":"LAN7","role":"gw"}]},
        {"id":"R4","type":"router","name":"R4","x":400,"y":860,"ifaces":[{"name":"eth0","lan":"LAN4","role":"peer","labelAt":[10,-150,"start"]},{"name":"eth1","lan":"LAN3","role":"gw"},{"name":"eth6","lan":"LAN8","role":"gw"}]},
        {"id":"PC5","type":"client","name":"PC5","x":150,"y":320,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN5","role":"dhcp"}]},
        {"id":"PC6","type":"client","name":"PC6","x":1370,"y":340,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN6","role":"dhcp"}]},
        {"id":"PC7","type":"client","name":"PC7","x":1370,"y":870,"color":"green","ifaces":[{"name":"eth0","lan":"LAN7","role":"dhcp"}]},
        {"id":"PC8","type":"client","name":"PC8","x":150,"y":850,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN8","role":"dhcp"}]}
      ]
    },
    {
      "id": 12,
      "name": "Partial Mesh",
      "short": "Partial Mesh Topology",
      "badge": "Partial Mesh",
      "group": "Topologies",
      "blurb": "Six routers in two rows, each linked to its neighbours, so most LANs have two or three ways in.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,90,430,190],"info":[430,155]},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[435,285,650,150],"info":[455,405],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[1155,285,650,150],"info":[1175,405],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN3","kind":"transit","color":"yellow","box":[370,470,370,260],"info":[420,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[780,470,370,260],"info":[795,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN5","kind":"transit","color":"yellow","box":[1500,470,370,260],"info":[1515,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN6","kind":"transit","color":"yellow","box":[435,815,650,150],"info":[455,935],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN7","kind":"transit","color":"yellow","box":[1155,815,650,150],"info":[1175,935],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN8","kind":"lan","color":"purple","box":[30,265,350,150],"info":[45,387],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN9","kind":"lan","color":"blue","box":[1870,305,370,155],"info":[1890,420],"sizes":[24,25,26]},
        {"id":"LAN10","kind":"lan","color":"orange","box":[30,795,350,150],"info":[45,917],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN11","kind":"lan","color":"green","box":[1870,835,370,155],"info":[1890,950],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":330,"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[10,-90,"start"]},{"name":"eth1","lan":"LAN1","role":"gw"},{"name":"eth2","lan":"LAN3","role":"gw","labelAt":[10,160,"start"]},{"name":"eth6","lan":"LAN8","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":1120,"y":330,"ifaces":[{"name":"eth0","lan":"LAN1","role":"peer"},{"name":"eth1","lan":"LAN2","role":"gw"},{"name":"eth2","lan":"LAN4","role":"gw","labelAt":[-10,160,"end"]}]},
        {"id":"R3","type":"router","name":"R3","x":1840,"y":330,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth2","lan":"LAN5","role":"gw","labelAt":[-10,160,"end"]},{"name":"eth7","lan":"LAN9","role":"gw"}]},
        {"id":"R4","type":"router","name":"R4","x":400,"y":860,"ifaces":[{"name":"eth0","lan":"LAN3","role":"peer","labelAt":[10,-150,"start"]},{"name":"eth1","lan":"LAN6","role":"gw"},{"name":"eth6","lan":"LAN10","role":"gw"}]},
        {"id":"R5","type":"router","name":"R5","x":1120,"y":860,"ifaces":[{"name":"eth0","lan":"LAN4","role":"peer","labelAt":[-10,-150,"end"]},{"name":"eth1","lan":"LAN6","role":"link"},{"name":"eth2","lan":"LAN7","role":"gw"}]},
        {"id":"R6","type":"router","name":"R6","x":1840,"y":860,"ifaces":[{"name":"eth0","lan":"LAN5","role":"peer","labelAt":[-10,-150,"end"]},{"name":"eth1","lan":"LAN7","role":"link"},{"name":"eth7","lan":"LAN11","role":"gw"}]},
        {"id":"PC8","type":"client","name":"PC8","x":150,"y":320,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN8","role":"dhcp"}]},
        {"id":"PC9","type":"client","name":"PC9","x":2090,"y":340,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN9","role":"dhcp"}]},
        {"id":"PC10","type":"client","name":"PC10","x":150,"y":850,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN10","role":"dhcp"}]},
        {"id":"PC11","type":"client","name":"PC11","x":2090,"y":870,"color":"green","ifaces":[{"name":"eth0","lan":"LAN11","role":"dhcp"}]}
      ]
    },
    {
      "id": 14,
      "name": "Full Mesh",
      "short": "Full Mesh Topology",
      "badge": "Full Mesh",
      "group": "Topologies",
      "blurb": "Four routers, each linked straight to every other: every LAN is one router away, by six links.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,90,430,190],"info":[430,155]},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[435,285,1010,150],"info":[545,405],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[505,75,"middle"]},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[60,470,370,490],"info":[75,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN5","kind":"transit","color":"yellow","box":[545,450,560,140],"info":[765,555],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[546,24,"end"]},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[1450,470,370,490],"info":[1500,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN6","kind":"transit","color":"yellow","box":[545,830,560,140],"info":[765,855],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[546,116,"end"]},
        {"id":"LAN3","kind":"transit","color":"yellow","box":[435,1045,1010,150],"info":[455,1165],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[505,75,"middle"]},
        {"id":"LAN7","kind":"lan","color":"purple","box":[30,265,350,150],"info":[45,387],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN8","kind":"lan","color":"blue","box":[1510,305,370,155],"info":[1530,420],"sizes":[24,25,26]},
        {"id":"LAN9","kind":"lan","color":"green","box":[1510,1065,370,155],"info":[1530,1180],"sizes":[24,25,26]},
        {"id":"LAN10","kind":"lan","color":"orange","box":[30,1025,350,150],"info":[45,1147],"sizes":[24,25,26],"nameLeft":true}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":330,"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[10,-90,"start"]},{"name":"eth1","lan":"LAN1","role":"gw"},{"name":"eth2","lan":"LAN4","role":"gw","labelAt":[-10,160,"end"]},{"name":"eth3","lan":"LAN5","role":"gw","labelAt":[170,150,"end"]},{"name":"eth6","lan":"LAN7","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":1480,"y":330,"ifaces":[{"name":"eth0","lan":"LAN1","role":"peer"},{"name":"eth2","lan":"LAN2","role":"gw","labelAt":[10,160,"start"]},{"name":"eth3","lan":"LAN6","role":"gw","labelAt":[-170,150,"start"]},{"name":"eth7","lan":"LAN8","role":"gw"}]},
        {"id":"R3","type":"router","name":"R3","x":1480,"y":1090,"ifaces":[{"name":"eth2","lan":"LAN5","role":"peer","labelAt":[-170,-150,"start"]},{"name":"eth0","lan":"LAN2","role":"link","labelAt":[10,-150,"start"]},{"name":"eth1","lan":"LAN3","role":"link","labelAt":[-70,-26,"end"]},{"name":"eth7","lan":"LAN9","role":"gw"}]},
        {"id":"R4","type":"router","name":"R4","x":400,"y":1090,"ifaces":[{"name":"eth0","lan":"LAN4","role":"peer","labelAt":[-10,-150,"end"]},{"name":"eth2","lan":"LAN6","role":"link","labelAt":[170,-150,"end"]},{"name":"eth1","lan":"LAN3","role":"gw","labelAt":[70,-26,"start"]},{"name":"eth6","lan":"LAN10","role":"gw"}]},
        {"id":"PC7","type":"client","name":"PC7","x":150,"y":320,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN7","role":"dhcp"}]},
        {"id":"PC8","type":"client","name":"PC8","x":1730,"y":340,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN8","role":"dhcp"}]},
        {"id":"PC9","type":"client","name":"PC9","x":1730,"y":1100,"color":"green","ifaces":[{"name":"eth0","lan":"LAN9","role":"dhcp"}]},
        {"id":"PC10","type":"client","name":"PC10","x":150,"y":1080,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN10","role":"dhcp"}]}
      ]
    },
    {
      "id": 13,
      "name": "Hybrid",
      "short": "Hybrid Topology",
      "badge": "Hybrid",
      "group": "Topologies",
      "blurb": "A ring core with a star off one corner and a shared bus off another: every kind of path at once.",
      "wan": [25,26,27,28,29],
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[370,90,430,190],"info":[430,155]},
        {"id":"LAN1","kind":"transit","color":"yellow","box":[435,285,650,150],"info":[455,405],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[780,470,370,260],"info":[795,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameLeft":true},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[370,470,370,260],"info":[420,590],"sizes":[26,27,28,29,30],"title":"Interconnect LAN"},
        {"id":"LAN3","kind":"transit","color":"yellow","box":[435,815,650,150],"info":[455,935],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[325,75,"middle"]},
        {"id":"LAN5","kind":"lan","color":"purple","box":[30,265,350,150],"info":[45,387],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN6","kind":"transit","color":"yellow","box":[1155,285,390,150],"info":[1175,405],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","nameAt":[195,75,"middle"]},
        {"id":"LAN7","kind":"lan","color":"blue","box":[1610,305,370,155],"info":[1630,420],"sizes":[24,25,26]},
        {"id":"LAN8","kind":"transit","color":"orange","box":[1155,815,800,150],"info":[1175,935],"sizes":[24,25,26,27,28],"title":"Bus","nameAt":[165,75,"middle"]},
        {"id":"LAN9","kind":"lan","color":"green","box":[1350,990,340,200],"info":[1365,1158],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN10","kind":"lan","color":"gray","box":[1750,990,340,200],"info":[1765,1158],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN11","kind":"lan","color":"orange","box":[30,795,350,150],"info":[45,917],"sizes":[24,25,26],"nameLeft":true}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"R1","x":400,"y":330,"ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[10,-90,"start"]},{"name":"eth1","lan":"LAN1","role":"gw"},{"name":"eth2","lan":"LAN4","role":"gw","labelAt":[10,160,"start"]},{"name":"eth6","lan":"LAN5","role":"gw"}]},
        {"id":"R2","type":"router","name":"R2","x":1120,"y":330,"ifaces":[{"name":"eth0","lan":"LAN1","role":"peer"},{"name":"eth2","lan":"LAN2","role":"gw","labelAt":[-10,160,"end"]},{"name":"eth3","lan":"LAN6","role":"gw"}]},
        {"id":"R3","type":"router","name":"R3","x":1120,"y":860,"ifaces":[{"name":"eth0","lan":"LAN2","role":"peer","labelAt":[-10,-150,"end"]},{"name":"eth1","lan":"LAN3","role":"link"},{"name":"eth2","lan":"LAN8","role":"gw"}]},
        {"id":"R4","type":"router","name":"R4","x":400,"y":860,"ifaces":[{"name":"eth0","lan":"LAN4","role":"peer","labelAt":[10,-150,"start"]},{"name":"eth1","lan":"LAN3","role":"gw"},{"name":"eth6","lan":"LAN11","role":"gw"}]},
        {"id":"R5","type":"router","name":"R5","x":1580,"y":330,"ifaces":[{"name":"eth0","lan":"LAN6","role":"peer"},{"name":"eth1","lan":"LAN7","role":"gw"}]},
        {"id":"R6","type":"router","name":"R6","x":1520,"y":860,"ifaces":[{"name":"eth0","lan":"LAN8","role":"peer"},{"name":"eth1","lan":"LAN9","role":"gw","labelAt":[10,150,"start"]}]},
        {"id":"R7","type":"router","name":"R7","x":1920,"y":860,"ifaces":[{"name":"eth0","lan":"LAN8","role":"peer"},{"name":"eth1","lan":"LAN10","role":"gw","labelAt":[10,150,"start"]}]},
        {"id":"PC5","type":"client","name":"PC5","x":150,"y":320,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN5","role":"dhcp"}]},
        {"id":"PC7","type":"client","name":"PC7","x":1830,"y":340,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN7","role":"dhcp"}]},
        {"id":"PC9","type":"client","name":"PC9","x":1520,"y":1080,"color":"green","ifaces":[{"name":"eth0","lan":"LAN9","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC10","type":"client","name":"PC10","x":1920,"y":1080,"color":"yellow","ifaces":[{"name":"eth0","lan":"LAN10","role":"dhcp","labelAt":[-38,-36,"end"]}]},
        {"id":"PC11","type":"client","name":"PC11","x":150,"y":850,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN11","role":"dhcp"}]}
      ]
    }
  ],
  "exercises": [
    {
      "id": "E1",
      "n": 1,
      "name": "Routing Exercise 1",
      "short": "Exercise 1",
      "blurb": "LAN1 on VyOS-1; LAN2 and LAN3 on VyOS-2, in 172.159.168.0/22 (the L3 drawing).",
      "fixed": {"WAN":"132.235.205.0/25","LAN1":"172.159.169.128/25","LAN4":"172.159.170.0/26","LAN2":"172.159.168.0/24","LAN3":"172.159.169.0/25"},
      "isp": "132.235.205.126",
      "edge": "132.235.205.4",
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[390,70,440,190],"info":[820,125],"infoAlign":"right"},
        {"id":"LAN1","kind":"lan","color":"blue","box":[-80,265,465,155],"info":[-65,392],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN4","kind":"transit","color":"yellow","box":[395,290,440,180],"info":[815,380],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN2","kind":"lan","color":"purple","box":[35,490,345,215],"info":[50,677],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN3","kind":"lan","color":"green","box":[415,490,380,220],"info":[775,680],"sizes":[24,25,26],"infoAlign":"right"}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"VyOS-1","x":400,"y":270,"namePos":"center","ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelAt":[12,-50,"start"]},{"name":"eth6","lan":"LAN1","role":"gw","labelAt":[-41,17,"end"]},{"name":"eth1","lan":"LAN4","role":"gw"}]},
        {"id":"R2","type":"router","name":"VyOS-2","x":400,"y":490,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN4","role":"peer","labelAt":[23,-53,"start"]},{"name":"eth4","lan":"LAN2","role":"gw","labelAt":[-47,19,"end"]},{"name":"eth5","lan":"LAN3","role":"gw","labelAt":[31,24,"start"]}]},
        {"id":"PC1","type":"client","name":"PC1","x":130,"y":335,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC2","type":"client","name":"PC2","x":180,"y":590,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN2","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":620,"y":580,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]}
      ]
    },
    {
      "id": "E2",
      "n": 2,
      "name": "Routing Exercise 2",
      "short": "Exercise 2",
      "blurb": "LAN1 on VyOS-1; LAN4 and LAN3 on VyOS-2, all /24s in 192.168.28.0/22, a /30 WAN.",
      "fixed": {"WAN":"180.111.249.168/30","LAN1":"192.168.28.0/24","LAN2":"192.168.29.0/24","LAN4":"192.168.31.0/24","LAN3":"192.168.30.0/24"},
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[390,65,430,195],"info":[810,135],"infoAlign":"right"},
        {"id":"LAN1","kind":"lan","color":"purple","box":[30,215,350,150],"info":[45,337],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[390,290,430,185],"info":[810,370],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN4","kind":"lan","color":"orange","box":[35,485,350,162],"info":[50,617],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN3","kind":"lan","color":"green","box":[415,490,370,155],"info":[435,608],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"VyOS-1","x":400,"y":270,"namePos":"center","ifaces":[{"name":"eth0","lan":"WAN","role":"wan"},{"name":"eth6","lan":"LAN1","role":"gw"},{"name":"eth1","lan":"LAN2","role":"gw"}]},
        {"id":"R2","type":"router","name":"VyOS-2","x":400,"y":490,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth5","lan":"LAN4","role":"gw","labelAt":[-43,10,"end"]},{"name":"eth7","lan":"LAN3","role":"gw","labelAt":[43,14,"start"]}]},
        {"id":"PC1","type":"client","name":"PC1","x":150,"y":270,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC4","type":"client","name":"PC4","x":155,"y":548,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN4","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":635,"y":520,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]}
      ]
    },
    {
      "id": "E3",
      "n": 3,
      "name": "Routing Exercise 3",
      "short": "Exercise 3",
      "blurb": "LAN1 and LAN5 on VyOS-1; LAN4 and LAN3 on VyOS-2, in 172.4.64.0/18, a /30 WAN.",
      "fixed": {"WAN":"157.152.45.92/30","LAN1":"172.4.121.0/24","LAN5":"172.4.125.0/24","LAN2":"172.4.122.0/24","LAN4":"172.4.67.0/24","LAN3":"172.4.66.0/24"},
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[390,70,435,200],"info":[810,155],"infoAlign":"right"},
        {"id":"LAN1","kind":"lan","color":"purple","box":[30,270,350,150],"info":[45,397],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN5","kind":"lan","color":"blue","box":[420,280,375,115],"info":[780,367],"sizes":[24,25,26],"infoAlign":"right"},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[390,400,430,170],"info":[810,480],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN4","kind":"lan","color":"orange","box":[30,585,350,162],"info":[45,717],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN3","kind":"lan","color":"green","box":[415,585,370,155],"info":[435,705],"sizes":[24,25,26]}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"VyOS-1","x":400,"y":290,"namePos":"center","ifaces":[{"name":"eth0","lan":"WAN","role":"wan","labelDy":80},{"name":"eth6","lan":"LAN1","role":"gw","labelAt":[-45,1,"end"]},{"name":"eth4","lan":"LAN5","role":"gw","labelAt":[42,5,"start"]},{"name":"eth1","lan":"LAN2","role":"gw","labelAt":[8,132,"start"]}]},
        {"id":"R2","type":"router","name":"VyOS-2","x":400,"y":585,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth5","lan":"LAN4","role":"gw","labelAt":[-46,15,"end"]},{"name":"eth7","lan":"LAN3","role":"gw","labelAt":[43,18,"start"]}]},
        {"id":"PC1","type":"client","name":"PC1","x":150,"y":320,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC5","type":"client","name":"PC5","x":660,"y":320,"color":"blue","ifaces":[{"name":"eth0","lan":"LAN5","role":"dhcp"}]},
        {"id":"PC4","type":"client","name":"PC4","x":150,"y":648,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN4","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":635,"y":635,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]}
      ]
    },
    {
      "id": "E4",
      "n": 4,
      "name": "Routing Exercise 4",
      "short": "Exercise 4",
      "blurb": "Three routers: VyOS-3 below VyOS-2, six networks in 10.76.0.0/21, a /30 WAN (the L4 drawing).",
      "fixed": {"WAN":"145.50.150.172/30","LAN1":"10.76.1.0/24","LAN2":"10.76.2.0/24","LAN4":"10.76.4.0/24","LAN3":"10.76.5.0/24","LAN5":"10.76.6.0/24","LAN6":"10.76.7.0/24"},
      "lans": [
        {"id":"WAN","kind":"wan","color":"red","box":[390,70,430,185],"info":[805,155],"infoAlign":"right"},
        {"id":"LAN1","kind":"lan","color":"purple","box":[25,255,350,150],"info":[40,377],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN2","kind":"transit","color":"yellow","box":[390,285,430,165],"info":[810,355],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN4","kind":"lan","color":"orange","box":[30,425,350,162],"info":[45,557],"sizes":[24,25,26],"nameLeft":true},
        {"id":"LAN3","kind":"lan","color":"green","box":[415,470,380,140],"info":[625,580],"sizes":[24,25,26],"infoAlign":"right"},
        {"id":"LAN5","kind":"transit","color":"blue","box":[390,620,435,110],"info":[815,685],"sizes":[26,27,28,29,30],"title":"Interconnect LAN","infoAlign":"right"},
        {"id":"LAN6","kind":"lan","color":"gray","box":[30,715,350,150],"info":[45,837],"sizes":[24,25,26],"nameLeft":true}
      ],
      "devices": [
        {"id":"NET","type":"cloud","name":"Internet","x":400,"y":48,"ifaces":[{"name":"isp","lan":"WAN","role":"isp"}]},
        {"id":"R1","type":"router","name":"VyOS-1","x":400,"y":270,"namePos":"center","ifaces":[{"name":"eth0","lan":"WAN","role":"wan"},{"name":"eth6","lan":"LAN1","role":"gw","labelAt":[-42,25,"end"]},{"name":"eth1","lan":"LAN2","role":"gw"}]},
        {"id":"R2","type":"router","name":"VyOS-2","x":400,"y":490,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN2","role":"peer"},{"name":"eth5","lan":"LAN4","role":"gw"},{"name":"eth7","lan":"LAN3","role":"gw","labelAt":[49,-2,"start"]},{"name":"eth2","lan":"LAN5","role":"gw","labelAt":[6,148,"start"]}]},
        {"id":"R3","type":"router","name":"VyOS-3","x":400,"y":770,"namePos":"center","ifaces":[{"name":"eth0","lan":"LAN5","role":"peer"},{"name":"eth4","lan":"LAN6","role":"gw"}]},
        {"id":"PC1","type":"client","name":"PC1","x":145,"y":310,"color":"purple","ifaces":[{"name":"eth0","lan":"LAN1","role":"dhcp"}]},
        {"id":"PC4","type":"client","name":"PC4","x":150,"y":488,"color":"orange","ifaces":[{"name":"eth0","lan":"LAN4","role":"dhcp"}]},
        {"id":"PC3","type":"client","name":"PC3","x":670,"y":515,"color":"green","ifaces":[{"name":"eth0","lan":"LAN3","role":"dhcp"}]},
        {"id":"PC6","type":"client","name":"PC6","x":150,"y":770,"color":"yellow","ifaces":[{"name":"eth0","lan":"LAN6","role":"dhcp"}]}
      ]
    }
  ]
};
