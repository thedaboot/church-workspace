// 써지는 로고(canvas) — 필기체 The를 쓰는 순서대로 드러내고 다붓이 뒤따라 올라온다(3.2초 한 바퀴).
// SVG mask 애니메이션은 아이폰 사파리에서 페이지를 멈췄다(2026-12-06 · docs/PITFALLS.md 55-g-a) — 그래서 canvas다.
// 쓰는 법: window.logoDraw(canvas, 시작시각ms?) → 멈추는 함수. index.html의 첫 화면 로고(.boot-splash canvas)는 이 파일이 스스로 시작하고
// 그 시각을 window.__logoT0에 둔다 — App.jsx CloudSplash가 같은 시각으로 이어 그린다(화면이 바뀌어도 처음부터 다시 쓰지 않는다).
// 번들 밖 파일이다(public/ · 번들 전에 그려야 해서) — 글자(SCRIPT·HANGUL)와 획(STROKES)은 scripts/brand/logo-source.png을 potrace로 딴 것.
(function () {
  var W = 1345, H = 1176, T = 3200;
  var SCRIPT = 'M1256 1C1216 8 1178 33 1120 90C1098 113 1081 131 1062 154C1050 169 1051 168 1033 168C976 165 922 154 824 126C719 96 610 77 540 77C408 77 315 118 247 207C208 259 194 327 213 375C215 380 216 384 216 384C216 384 211 389 205 394C124 452 62 520 33 582C-17 687 -8 773 56 819C97 848 192 860 268 845C335 832 411 801 457 766C493 739 547 686 587 637C628 587 702 477 772 361L781 346 822 346C860 346 864 346 866 344C871 340 871 334 867 329L864 326 830 325L795 325 805 310C837 262 871 223 890 211C906 201 924 196 943 196C951 196 1016 200 1020 200C1021 200 974 264 913 345C854 424 770 536 727 595C684 653 643 708 637 716C625 733 624 734 626 737C632 745 679 728 703 710C721 698 727 691 807 586C900 465 907 458 932 438C969 408 1001 407 996 436C992 459 986 469 908 578C833 684 832 686 832 714C831 742 850 757 876 750C909 742 939 718 998 655C1019 633 1036 614 1037 614C1037 614 1036 619 1034 625C1020 685 1031 735 1063 751C1085 763 1125 763 1153 751C1182 739 1209 719 1250 678C1286 642 1341 580 1340 577C1339 575 1338 576 1328 585C1248 656 1171 703 1133 703C1102 703 1079 673 1087 642C1099 595 1148 554 1202 547C1222 545 1228 543 1229 539C1230 534 1226 530 1215 528C1190 523 1180 499 1188 465C1197 432 1233 405 1273 402C1302 401 1321 414 1321 436C1321 457 1303 473 1272 478C1264 479 1264 480 1272 482C1306 488 1332 475 1341 448C1356 405 1323 378 1263 383C1219 387 1186 401 1160 428C1124 464 1121 502 1151 524L1158 529 1147 532C1121 539 1098 550 1083 565C1078 570 1076 571 1076 569C1078 564 1077 548 1075 546C1072 543 1071 544 1057 561C995 640 932 699 888 721C869 730 868 730 875 720C930 643 1020 510 1024 502C1036 478 1040 456 1035 437C1025 400 980 387 940 409C937 411 935 412 935 412C935 411 965 370 1002 321C1039 271 1075 222 1083 212L1096 194 1108 191C1163 175 1219 150 1254 124C1329 68 1331 -11 1256 1ZM1258 27C1225 38 1171 89 1120 157L1118 161 1122 161C1186 151 1294 77 1294 43C1294 28 1276 20 1258 27ZM449 128C375 132 328 151 282 194C239 236 222 296 239 347C242 353 251 372 252 372C252 372 257 370 263 367C336 330 464 314 524 334C585 354 606 401 585 465C563 531 481 605 395 637C284 679 201 669 190 614C186 598 188 596 196 603C240 644 326 638 431 586C500 553 552 494 564 439C576 382 536 346 461 346C405 346 323 362 277 382C260 390 260 390 273 405C305 445 374 464 456 456C473 454 474 454 474 457C474 460 471 461 456 466C364 494 288 474 234 410L230 405 223 410C178 440 122 493 90 535C14 635 14 739 90 777C112 788 136 792 183 793C283 795 373 768 454 715C526 667 619 559 700 431C717 403 750 348 750 346C750 346 735 346 718 346C697 346 684 346 682 345C677 343 674 336 676 331C679 324 678 324 724 324L765 324 775 310C817 249 859 199 874 191L877 189 873 188C867 187 842 182 817 179C780 174 719 163 625 145C550 130 502 125 449 128Z';
  var HANGUL = 'M489 999L489 1176 561 1176L633 1176 633 1121L634 1066 648 1065L662 1065 662 993L662 921 648 921L633 921 633 872L633 822 561 822L489 822 489 999ZM686 904L686 982 766 982L846 982 846 973C846 962 846 963 852 964C875 968 940 976 977 980C1003 982 1077 982 1095 980C1135 976 1153 969 1160 955C1161 951 1162 946 1162 888L1162 826 1082 826L1002 826 1002 878C1002 929 1002 930 1000 932C994 937 979 938 932 938C892 937 848 935 846 933C846 933 846 908 846 879L846 826 766 826L686 826 686 904ZM393 834C365 847 315 863 281 870C250 877 226 879 192 879L166 878 166 907L166 935 240 935L314 936 241 947C201 954 168 960 167 960C166 960 166 981 166 1059L166 1157 314 1157L463 1157 470 1106C475 1078 479 1055 479 1054C479 1052 475 1052 399 1052L319 1052 318 993L318 935 391 935L465 935 465 882L465 830 433 830L401 830 393 834ZM891 844C866 856 876 887 914 916C924 924 924 924 936 914C970 887 979 863 961 847C951 838 935 839 927 849L924 852 919 848C911 840 901 839 891 844ZM672 1021L673 1048 757 1048L841 1048 841 1056L841 1064 795 1064L749 1064 731 1090C721 1104 702 1129 691 1145C679 1161 669 1175 669 1175C669 1176 714 1176 769 1176L868 1176 886 1140C895 1121 904 1102 905 1100L908 1096 924 1096L940 1096 959 1136L979 1176 1079 1176C1162 1176 1179 1176 1178 1175C1177 1173 1136 1116 1115 1088L1098 1065 1052 1064L1006 1064 1006 1056L1006 1048 1091 1048L1175 1048 1175 1021L1175 994 923 994L672 994 672 1021Z';
  var STROKES = [{"d":"M470 458C330 485 235 425 222 310C212 180 380 92 560 100C760 112 900 172 1050 180C1150 120 1235 28 1292 22C1335 40 1250 130 1100 182","w":100,"dur":0.437,"at":0},{"d":"M885 192C800 262 720 400 640 520C540 662 420 762 200 802C60 820 0 742 20 660C60 520 200 400 262 370C400 320 562 312 582 420C590 520 450 620 300 650C240 656 196 640 190 600","w":135,"dur":0.437,"at":0.437},{"d":"M690 335L862 335","w":60,"dur":0.073,"at":0.874},{"d":"M1085 200L640 725","w":120,"dur":0.175,"at":0.947},{"d":"M770 600C860 482 960 400 992 420C1030 450 960 540 900 630C850 700 832 745 872 740C940 720 1010 640 1070 552","w":90,"dur":0.175,"at":1.122},{"d":"M1270 480C1342 470 1345 392 1260 386C1170 386 1130 450 1150 510C1160 530 1190 535 1225 538C1120 560 1050 620 1046 690C1050 760 1110 760 1180 712C1240 670 1290 630 1340 580","w":112,"dur":0.204,"at":1.297}];
  var ready = null;
  function prep() {
    if (ready) return ready;
    var el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    ready = { script: new Path2D(SCRIPT), han: new Path2D(HANGUL), strokes: STROKES.map(function (s) { el.setAttribute('d', s.d); return { p: new Path2D(s.d), len: el.getTotalLength(), w: s.w, at: s.at * 1000, dur: s.dur * 1000 }; }) };
    return ready;
  }
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var ease = function (x) { return 1 - Math.pow(1 - x, 3); };
  window.logoDraw = function (canvas, t0) {
    var g = prep(), ctx = canvas.getContext('2d'), layer = document.createElement('canvas'), lx = layer.getContext('2d'), cover = document.createElement('canvas'), cx = cover.getContext('2d');
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, raf = 0, start = t0 || performance.now();
    function frame(now) {
      if (!canvas.isConnected) return;   // React가 걷어 간 뒤에는 멈춘다
      var box = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
      var w = Math.max(1, Math.round(box.width * dpr)), h = Math.max(1, Math.round(box.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = layer.width = cover.width = w; canvas.height = layer.height = cover.height = h; }
      var k = h / H, t = still ? 2000 : (now - start) % T, color = getComputedStyle(canvas).color;
      // 필기체: 다 칠한 글자에서 지금까지 쓴 획이 덮은 자리만 남긴다
      lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, w, h); lx.setTransform(k, 0, 0, k, 0, 0);
      lx.globalCompositeOperation = 'source-over'; lx.fillStyle = color; lx.fill(g.script, 'evenodd');
      if (t < 1500) {
        lx.globalCompositeOperation = 'destination-in'; lx.lineCap = 'round'; lx.lineJoin = 'round'; lx.strokeStyle = '#000';
        cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, w, h);
        cx.setTransform(k, 0, 0, k, 0, 0); cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.strokeStyle = '#000';
        g.strokes.forEach(function (s) { var p = clamp((t - s.at) / s.dur); if (p <= 0) return; cx.lineWidth = s.w; cx.setLineDash([s.len * p, s.len * 2]); cx.stroke(s.p); });
        lx.setTransform(1, 0, 0, 1, 0, 0); lx.drawImage(cover, 0, 0);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = t > T * .88 ? 1 - clamp((t - T * .88) / (T * .12)) : 1;
      var all = ctx.globalAlpha;
      ctx.drawImage(layer, 0, 0);
      var hp = ease(clamp((t - 1350) / 500));
      if (hp > 0) { ctx.globalAlpha = all * hp; ctx.setTransform(k, 0, 0, k, 0, (1 - hp) * 60 * k); ctx.fillStyle = color; ctx.fill(g.han, 'evenodd'); }
      ctx.globalAlpha = 1;
      if (!still) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return function () { cancelAnimationFrame(raf); };
  };
  var boot = document.querySelector('.boot-splash canvas.logo-draw');
  if (boot) { window.__logoT0 = performance.now(); window.logoDraw(boot, window.__logoT0); }
})();
