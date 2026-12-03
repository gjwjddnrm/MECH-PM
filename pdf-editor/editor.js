(function(){
  // 작업용 스크립트는 ../lib/pdf.worker.min.js 를 같은 창에서 씀 (외부 CDN 사용 안 함)
  var PDFJS_OPTS = { isEvalSupported:false, cMapUrl:'../lib/cmaps/', cMapPacked:true, standardFontDataUrl:'../lib/standard_fonts/' };
  function pdfOpen(bytes){ var o = Object.assign({}, PDFJS_OPTS); o.data = bytes; return pdfjsLib.getDocument(o); }

  var BASELINE_SCALE = 1.6;
  var editScale = 1.6;
  var pdfDoc = null;
  var pdfBytesOriginal = null;
  var fileNameBase = 'document';
  var numPages = 0;
  var currentPage = 1;
  var annotations = {};
  var undoStack = [], redoStack = [];
  var tool = 'select';
  var currentShapeType = 'rect';
  var currentColor = '#FF0000';
  var currentStroke = 2;
  var currentOpacity = 0.4;
  var currentFontSize = 16;
  var currentTextFont = "'Malgun Gothic','Apple SD Gothic Neo',sans-serif";
  var currentTextBold = false;
  var currentFill = false;
  var currentFillOpacity = 0.5;
  var currentShowBorder = true;
  var currentBrushWidth = 18;
  var currentBrushOpacity = 0.55;
  var currentMagicOpacity = 0.8;
  var currentMagicThreshold = 60;
  var currentMagicRadius = 200;
  var selectedId = null;
  var selectedGroupIds = [];
  var isDrawing = false, drawStart = null, tempAnn = null;
  var polygonDraft = null;
  var lastMousePos = {x:0, y:0};
  var dragMode = null, dragOffset = null;
  var preActionSnapshot = null;
  var idCounter = 1;
  var pdfCtx = null, overlayCtx = null;
  var pdfCanvas = null, overlayCanvas = null, pageWrap = null, textLayerDiv = null;
  var OUTPUT_SCALE = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
  var EXPORT_TEXT_SCALE = 3;
  var pageCssWidth = 0, pageCssHeight = 0;
  var activeTextEditor = null;

  var fileInput = document.getElementById('pmeFileInput');
  var dropIndicator = document.getElementById('pmeDropIndicator');
  var pmeAppEl = document.getElementById('pmeApp');
  var uploadBtn = document.getElementById('pmeUploadBtn');
  var exportBtn = document.getElementById('pmeExportBtn');
  var exportScaleSelect = document.getElementById('pmeExportScale');
  var pageManagerBtn = document.getElementById('pmePageManagerBtn');
  var resetBtn = document.getElementById('pmeResetBtn');
  var modalBackdrop = document.getElementById('pmeModalBackdrop');
  var modalClose = document.getElementById('pmeModalClose');
  var modalHeaderCount = document.getElementById('pmeModalHeaderCount');
  var modalGrid = document.getElementById('pmeModalGrid');
  var modalStatus = document.getElementById('pmeModalStatus');
  var selectAllBtn = document.getElementById('pmeSelectAll');
  var resetOrderBtn = document.getElementById('pmeResetOrder');
  var selectNoneBtn = document.getElementById('pmeSelectNone');
  var appendFileInput = document.getElementById('pmeAppendFileInput');
  var exportSelectedPdfBtn = document.getElementById('pmeExportSelectedPdf');
  var exportSelectedJpgBtn = document.getElementById('pmeExportSelectedJpg');
  var exportSelectedWordBtn = document.getElementById('pmeExportSelectedWord');
  var deleteSelectedPagesBtn = document.getElementById('pmeDeleteSelectedPages');
  var pageManagerSelection = {};
  var pageOrder = [];
  var pageRotations = {};
  var filenameLabel = document.getElementById('pmeFilenameLabel');
  var pageNav = document.getElementById('pmePageNav');
  var pageJumpInput = document.getElementById('pmePageJumpInput');
  var pageTotalEl = document.getElementById('pmePageTotal');
  var prevPageBtn = document.getElementById('pmePrevPage');
  var nextPageBtn = document.getElementById('pmeNextPage');
  var zoomControls = document.getElementById('pmeZoomControls');
  var zoomLabel = document.getElementById('pmeZoomLabel');
  var zoomInBtn = document.getElementById('pmeZoomIn');
  var zoomOutBtn = document.getElementById('pmeZoomOut');
  var zoomFitBtn = document.getElementById('pmeZoomFit');
  var canvasArea = document.getElementById('pmeCanvasArea');
  var emptyState = document.getElementById('pmeEmptyState');
  var statusEl = document.getElementById('pmeStatus');
  var undoBtn = document.getElementById('pmeUndo');
  var redoBtn = document.getElementById('pmeRedo');
  var deleteBtn = document.getElementById('pmeDelete');
  var strokeInput = document.getElementById('pmeStroke');
  var opacityInput = document.getElementById('pmeOpacity');
  var fontSizeInput = document.getElementById('pmeFontSize');
  var textFontSelect = document.getElementById('pmeTextFont');
  var textBoldCheckbox = document.getElementById('pmeTextBold');
  var fillCheckbox = document.getElementById('pmeFill');
  var fillOpacityInput = document.getElementById('pmeFillOpacity');
  var showBorderCheckbox = document.getElementById('pmeShowBorder');
  var brushWidthInput = document.getElementById('pmeBrushWidth');
  var brushOpacityInput = document.getElementById('pmeBrushOpacity');
  var magicOpacityInput = document.getElementById('pmeMagicOpacity');
  var magicThresholdInput = document.getElementById('pmeMagicThreshold');
  var magicRadiusInput = document.getElementById('pmeMagicRadius');
  var customColorInput = document.getElementById('pmeCustomColor');

  function updateStylePanelVisibility(){
    document.getElementById('pmeRectControls').style.display = (tool==='shape' || tool==='polygon') ? 'block' : 'none';
    document.getElementById('pmeHighlightControls').style.display = (tool==='highlight') ? 'block' : 'none';
    document.getElementById('pmeTextControls').style.display = (tool==='text') ? 'block' : 'none';
    document.getElementById('pmeBrushControls').style.display = (tool==='brush') ? 'block' : 'none';
    document.getElementById('pmePolygonHint').style.display = (tool==='polygon') ? 'block' : 'none';
    document.getElementById('pmeMagicControls').style.display = (tool==='magic') ? 'block' : 'none';
  }

  function updateInteractionMode(){
    if(!textLayerDiv || !overlayCanvas) return;
    overlayCanvas.style.pointerEvents = 'auto';
    textLayerDiv.classList.remove('active');
    if(window.getSelection) window.getSelection().removeAllRanges();
  }

  document.querySelectorAll('.pme-tool-btn').forEach(function(btn){
    btn.addEventListener('click', function(){
      document.querySelectorAll('.pme-tool-btn').forEach(function(b){ b.classList.remove('active'); });
      btn.classList.add('active');
      tool = btn.getAttribute('data-tool');
      if(tool==='shape') currentShapeType = btn.getAttribute('data-shape');
      selectedId = null;
      selectedGroupIds = [];
      polygonDraft = null;
      updateStylePanelVisibility();
      updateInteractionMode();
      closeTextEditor(true);
      redraw();
      updateDeleteBtn();
    });
  });

  document.querySelectorAll('.pme-swatch').forEach(function(sw){
    sw.addEventListener('click', function(){
      document.querySelectorAll('.pme-swatch').forEach(function(s){ s.classList.remove('active'); });
      sw.classList.add('active');
      currentColor = sw.getAttribute('data-color');
      applyStyleToSelection();
    });
  });
  customColorInput.addEventListener('input', function(){
    document.querySelectorAll('.pme-swatch').forEach(function(s){ s.classList.remove('active'); });
    currentColor = customColorInput.value;
    applyStyleToSelection();
  });
  strokeInput.addEventListener('input', function(){ currentStroke = parseInt(strokeInput.value,10); applyStyleToSelection(); });
  opacityInput.addEventListener('input', function(){ currentOpacity = parseInt(opacityInput.value,10)/100; applyStyleToSelection(); });
  fontSizeInput.addEventListener('input', function(){ currentFontSize = parseInt(fontSizeInput.value,10)||16; applyStyleToSelection(); });
  textFontSelect.addEventListener('change', function(){ currentTextFont = textFontSelect.value; applyStyleToSelection(); });
  textBoldCheckbox.addEventListener('change', function(){ currentTextBold = textBoldCheckbox.checked; applyStyleToSelection(); });
  fillCheckbox.addEventListener('change', function(){ currentFill = fillCheckbox.checked; applyStyleToSelection(); });
  fillOpacityInput.addEventListener('input', function(){ currentFillOpacity = parseInt(fillOpacityInput.value,10)/100; applyStyleToSelection(); });
  showBorderCheckbox.addEventListener('change', function(){ currentShowBorder = showBorderCheckbox.checked; applyStyleToSelection(); });
  brushWidthInput.addEventListener('input', function(){ currentBrushWidth = parseInt(brushWidthInput.value,10); applyStyleToSelection(); });
  brushOpacityInput.addEventListener('input', function(){ currentBrushOpacity = parseInt(brushOpacityInput.value,10)/100; applyStyleToSelection(); });
  magicOpacityInput.addEventListener('input', function(){ currentMagicOpacity = parseInt(magicOpacityInput.value,10)/100; applyStyleToSelection(); });
  magicThresholdInput.addEventListener('input', function(){ currentMagicThreshold = parseInt(magicThresholdInput.value,10); });
  magicRadiusInput.addEventListener('input', function(){ currentMagicRadius = parseInt(magicRadiusInput.value,10); });

  function applyStyleToSelection(){
    if(selectedGroupIds.length){
      selectedGroupIds.forEach(function(id){
        var ann = findAnnById(id);
        if(!ann) return;
        if(ann.type==='shape'){ ann.color=currentColor; ann.strokeWidth=currentStroke; ann.fill=currentFill; ann.fillOpacity=currentFillOpacity; ann.showBorder=currentShowBorder; }
        else if(ann.type==='highlight'){ ann.color=currentColor; ann.opacity=currentOpacity; }
        else if(ann.type==='text'){ ann.color=currentColor; ann.fontSize=currentFontSize; ann.fontFamily=currentTextFont; ann.bold=currentTextBold; }
        else if(ann.type==='brush'){ ann.color=currentColor; ann.strokeWidth=currentBrushWidth; ann.opacity=currentBrushOpacity; }
        else if(ann.type==='polygon'){ ann.color=currentColor; ann.strokeWidth=currentStroke; ann.fill=currentFill; ann.fillOpacity=currentFillOpacity; ann.showBorder=currentShowBorder; }
        else if(ann.type==='magicfill'){ ann.color=currentColor; ann.opacity=currentMagicOpacity; }
      });
      redraw();
    }
  }

  function mergePdfFilesInOrder(existingBytes, fileArray){
    var basePromise = existingBytes ? PDFLib.PDFDocument.load(existingBytes) : PDFLib.PDFDocument.create();
    return basePromise.then(function(baseDoc){
      var chain = Promise.resolve();
      fileArray.forEach(function(file){
        chain = chain.then(function(){
          return file.arrayBuffer().then(function(buf){
            return PDFLib.PDFDocument.load(buf).then(function(addDoc){
              var indices = addDoc.getPages().map(function(_, idx){ return idx; });
              return baseDoc.copyPages(addDoc, indices).then(function(copied){
                copied.forEach(function(p){ baseDoc.addPage(p); });
              });
            });
          });
        });
      });
      return chain.then(function(){ return baseDoc.save(); });
    });
  }

  function loadMergedAsMainDoc(mergedBytes, displayName){
    pdfBytesOriginal = mergedBytes;
    return pdfOpen(mergedBytes.slice()).promise.then(function(doc){
      pdfDoc = doc;
      numPages = doc.numPages;
      annotations = {};
      undoStack = []; redoStack = [];
      selectedId = null;
      selectedGroupIds = [];
      currentPage = 1;
      pageOrder = [];
      for(var pn=1; pn<=numPages; pn++) pageOrder.push(pn);
      pageManagerSelection = {};
      pageRotations = {};
      emptyState.style.display = 'none';
      pageNav.style.display = 'flex';
      zoomControls.style.display = 'flex';
      exportBtn.disabled = false;
      pageManagerBtn.disabled = false;
      resetBtn.disabled = false;
      filenameLabel.textContent = displayName;
      return doc.getPage(1).then(function(page){
        var vp1 = page.getViewport({scale:1});
        editScale = computeFitScale(vp1.width, vp1.height);
        updateZoomLabel();
        renderPage(1);
        updateUndoRedoBtns();
      });
    });
  }

  function filterPdfFiles(fileList){
    return Array.prototype.filter.call(fileList, function(f){
      return (f.type==='application/pdf') || /\.pdf$/i.test(f.name);
    });
  }

  function handleIncomingFiles(fileList){
    var files = filterPdfFiles(fileList);
    if(!files.length) return;
    if(!pdfDoc){
      statusEl.textContent = '불러오는 중... (' + files.length + '개 파일 합치는 중)';
      fileNameBase = files[0].name.replace(/\.pdf$/i,'');
      var displayName = files.length>1 ? (files[0].name + ' 외 ' + (files.length-1) + '개') : files[0].name;
      mergePdfFilesInOrder(null, files).then(function(mergedBytes){
        return loadMergedAsMainDoc(mergedBytes, displayName);
      }).catch(function(err){
        console.error(err);
        statusEl.textContent = '불러오기 중 오류가 발생했습니다';
      });
    } else {
      modalStatus.textContent = 'PDF ' + files.length + '개 추가하는 중...';
      mergePdfFilesInOrder(pdfBytesOriginal, files).then(function(mergedBytes){
        pdfBytesOriginal = mergedBytes;
        return pdfOpen(mergedBytes.slice()).promise;
      }).then(function(doc){
        pdfDoc = doc;
        numPages = doc.numPages;
        syncPageOrder();
        renderModalGrid();
        renderPage(currentPage);
        modalStatus.textContent = '페이지가 추가되었습니다 (총 ' + numPages + '페이지)';
      }).catch(function(err){
        console.error(err);
        modalStatus.textContent = 'PDF 추가 중 오류가 발생했습니다';
      });
    }
  }

  uploadBtn.addEventListener('click', function(){ fileInput.click(); });

  resetBtn.addEventListener('click', function(){
    if(!pdfDoc && !pdfBytesOriginal) return;
    var ok = confirm('업로드한 PDF와 지금까지 작업한 모든 주석이 사라집니다. 초기화할까요?');
    if(!ok) return;

    closeTextEditor(false);
    closePageManager();

    pdfDoc = null;
    pdfBytesOriginal = null;
    fileNameBase = 'document';
    numPages = 0;
    currentPage = 1;
    annotations = {};
    undoStack = []; redoStack = [];
    selectedId = null; selectedGroupIds = [];
    polygonDraft = null;
    tempAnn = null; isDrawing = false; drawStart = null;
    dragMode = null; dragOffset = null;
    preActionSnapshot = null;
    magicImageCache = {};
    pageManagerSelection = {};
    pageRotations = {};
    pageOrder = [];

    if(pageWrap && pageWrap.parentNode){ pageWrap.parentNode.removeChild(pageWrap); }
    pageWrap = null; pdfCanvas = null; overlayCanvas = null; textLayerDiv = null;
    pdfCtx = null; overlayCtx = null;

    fileInput.value = '';
    filenameLabel.textContent = '';
    statusEl.textContent = 'PDF 파일을 업로드해 주세요';
    emptyState.style.display = 'flex';
    pageNav.style.display = 'none';
    zoomControls.style.display = 'none';
    exportBtn.disabled = true;
    pageManagerBtn.disabled = true;
    resetBtn.disabled = true;
    updateUndoRedoBtns();
    updateDeleteBtn();
  });

  fileInput.addEventListener('change', function(e){
    handleIncomingFiles(e.target.files);
    fileInput.value = '';
  });

  var dragCounter = 0;
  function hasFiles(e){ return !!(e.dataTransfer && e.dataTransfer.types && Array.prototype.indexOf.call(e.dataTransfer.types,'Files')!==-1); }
  document.addEventListener('dragenter', function(e){
    if(!hasFiles(e)) return;
    e.preventDefault();
    dragCounter++;
    dropIndicator.classList.add('show');
    pmeAppEl.classList.add('pme-dragover');
  });
  document.addEventListener('dragover', function(e){
    if(!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  ['dragleave'].forEach(function(evtName){
    document.addEventListener(evtName, function(e){
      dragCounter = Math.max(0, dragCounter-1);
      if(dragCounter===0){
        dropIndicator.classList.remove('show');
        pmeAppEl.classList.remove('pme-dragover');
      }
    });
  });
  document.addEventListener('drop', function(e){
    if(!hasFiles(e)) return;
    e.preventDefault();
    if(!e.dataTransfer.files || !e.dataTransfer.files.length){ dragCounter = 0; dropIndicator.classList.remove('show'); pmeAppEl.classList.remove('pme-dragover'); return; }
    dragCounter = 0;
    dropIndicator.classList.remove('show');
    pmeAppEl.classList.remove('pme-dragover');
    handleIncomingFiles(e.dataTransfer.files);
  });

  prevPageBtn.addEventListener('click', function(){
    var idx = pageOrder.indexOf(currentPage);
    if(idx>0) renderPage(pageOrder[idx-1]);
  });
  nextPageBtn.addEventListener('click', function(){
    var idx = pageOrder.indexOf(currentPage);
    if(idx>=0 && idx<pageOrder.length-1) renderPage(pageOrder[idx+1]);
  });

  function jumpToTypedPage(){
    if(!pdfDoc) return;
    var curPos = pageOrder.indexOf(currentPage)+1;
    var pos = parseInt(pageJumpInput.value, 10);
    if(isNaN(pos)) pos = curPos;
    pos = Math.max(1, Math.min(numPages, pos));
    pageJumpInput.value = pos;
    var target = pageOrder[pos-1];
    if(target!==undefined && target!==currentPage) renderPage(target);
  }
  pageJumpInput.addEventListener('keydown', function(e){
    if(e.key==='Enter'){ e.preventDefault(); jumpToTypedPage(); pageJumpInput.blur(); }
  });
  pageJumpInput.addEventListener('blur', jumpToTypedPage);
  pageJumpInput.addEventListener('click', function(e){ e.stopPropagation(); pageJumpInput.select(); });

  function computeFitScale(vpWidth, vpHeight){
    var padW = 60, padH = 60;
    var areaW = Math.max(canvasArea.clientWidth - padW, 200);
    var areaH = Math.max(canvasArea.clientHeight - padH, 200);
    var s = Math.min(areaW/vpWidth, areaH/vpHeight);
    return Math.max(0.4, Math.min(s, 4));
  }
  function updateZoomLabel(){
    zoomLabel.textContent = Math.round(editScale/BASELINE_SCALE*100) + '%';
  }
  function rescaleAnnotations(ratio){
    Object.keys(annotations).forEach(function(pnum){
      annotations[pnum].forEach(function(a){
        a.x *= ratio; a.y *= ratio; a.w *= ratio; a.h *= ratio;
        if(a.fontSize) a.fontSize *= ratio;
        if(a.strokeWidth) a.strokeWidth = Math.max(1, a.strokeWidth*ratio);
        if(a.points){ a.points.forEach(function(pt){ pt.x *= ratio; pt.y *= ratio; }); }
      });
    });
  }
  function setZoom(newScale){
    newScale = Math.max(0.4, Math.min(newScale, 4));
    var ratio = newScale/editScale;
    rescaleAnnotations(ratio);
    editScale = newScale;
    updateZoomLabel();
    if(pdfDoc) renderPage(currentPage);
  }
  zoomInBtn.addEventListener('click', function(){ setZoom(editScale*1.2); });
  zoomOutBtn.addEventListener('click', function(){ setZoom(editScale/1.2); });
  zoomFitBtn.addEventListener('click', function(){
    if(!pdfDoc) return;
    pdfDoc.getPage(currentPage).then(function(page){
      var vp1 = page.getViewport({scale:1});
      setZoom(computeFitScale(vp1.width, vp1.height));
    });
  });

  function renderPage(num){
    closeTextEditor(true);
    currentPage = num;
    selectedId = null;
    selectedGroupIds = [];
    updateDeleteBtn();
    pdfDoc.getPage(num).then(function(page){
      var viewport = page.getViewport({scale: editScale});
      if(!pageWrap){
        pageWrap = document.createElement('div');
        pageWrap.className = 'pme-page-wrap';
        pdfCanvas = document.createElement('canvas');
        textLayerDiv = document.createElement('div');
        textLayerDiv.className = 'pme-textlayer';
        overlayCanvas = document.createElement('canvas');
        overlayCanvas.className = 'pme-overlay';
        pageWrap.appendChild(pdfCanvas);
        pageWrap.appendChild(textLayerDiv);
        pageWrap.appendChild(overlayCanvas);
        canvasArea.appendChild(pageWrap);
        pdfCtx = pdfCanvas.getContext('2d');
        overlayCtx = overlayCanvas.getContext('2d');
        attachOverlayEvents();
      }
      pageCssWidth = viewport.width; pageCssHeight = viewport.height;
      pdfCanvas.width = Math.floor(viewport.width*OUTPUT_SCALE); pdfCanvas.height = Math.floor(viewport.height*OUTPUT_SCALE);
      pdfCanvas.style.width = viewport.width + 'px'; pdfCanvas.style.height = viewport.height + 'px';
      overlayCanvas.width = Math.floor(viewport.width*OUTPUT_SCALE); overlayCanvas.height = Math.floor(viewport.height*OUTPUT_SCALE);
      overlayCanvas.style.width = viewport.width + 'px'; overlayCanvas.style.height = viewport.height + 'px';
      overlayCtx.setTransform(OUTPUT_SCALE, 0, 0, OUTPUT_SCALE, 0, 0);
      pageWrap.style.width = viewport.width + 'px';
      pageWrap.style.height = viewport.height + 'px';
      textLayerDiv.style.width = viewport.width + 'px';
      textLayerDiv.style.height = viewport.height + 'px';
      textLayerDiv.innerHTML = '';
      page.render({canvasContext: pdfCtx, viewport: viewport, transform: [OUTPUT_SCALE,0,0,OUTPUT_SCALE,0,0]}).promise.then(function(){
        redraw();
        var curPos = pageOrder.indexOf(currentPage)+1;
        if(curPos<1) curPos = 1;
        pageJumpInput.value = curPos;
        pageJumpInput.max = numPages;
        pageTotalEl.textContent = numPages;
        prevPageBtn.disabled = curPos<=1;
        nextPageBtn.disabled = curPos>=numPages;
        statusEl.textContent = fileNameBase + '.pdf' + '\n' + numPages + '페이지';
        updateInteractionMode();
        page.getTextContent().then(function(textContent){
          buildTextLayer(textContent, textLayerDiv, viewport);
        });
      });
    });
  }

  function buildTextLayer(textContent, container, viewport){
    container.innerHTML = '';
    var items = textContent.items;
    var frag = document.createDocumentFragment();
    for(var i=0;i<items.length;i++){
      var item = items[i];
      if(!item.str || item.str.length===0) continue;
      var tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      var fontHeight = Math.hypot(tx[2], tx[3]);
      if(fontHeight < 1) continue;
      var angleRad = Math.atan2(tx[1], tx[0]);
      var span = document.createElement('span');
      span.textContent = item.str;
      span.style.position = 'absolute';
      span.style.left = '0';
      span.style.top = '0';
      span.style.fontSize = fontHeight + 'px';
      span.style.fontFamily = 'sans-serif';
      span.style.whiteSpace = 'pre';
      span.style.transformOrigin = '0% 0%';
      var left = tx[4];
      var top = tx[5] - fontHeight;
      var transformStr = 'translate(' + left.toFixed(2) + 'px,' + top.toFixed(2) + 'px)';
      if(Math.abs(angleRad) > 0.001) transformStr += ' rotate(' + angleRad.toFixed(4) + 'rad)';
      span.style.transform = transformStr;
      if(item.width){
        span.setAttribute('data-raw-width', String(item.width));
      }
      frag.appendChild(span);
    }
    container.appendChild(frag);
    var scaleX = Math.hypot(viewport.transform[0], viewport.transform[1]);
    var spans = container.querySelectorAll('span[data-raw-width]');
    spans.forEach(function(span){
      var rawWidth = parseFloat(span.getAttribute('data-raw-width'));
      if(!rawWidth || rawWidth<=0) return;
      var targetWidth = rawWidth * scaleX;
      var actual = span.getBoundingClientRect().width;
      if(actual>0){
        var sx = targetWidth/actual;
        if(isFinite(sx) && sx>0.1 && sx<10){
          span.style.transform += ' scaleX(' + sx.toFixed(4) + ')';
        }
      }
    });
  }

  function pageAnns(){ if(!annotations[currentPage]) annotations[currentPage]=[]; return annotations[currentPage]; }
  function findAnnById(id){ var arr = pageAnns(); for(var i=0;i<arr.length;i++) if(arr[i].id===id) return arr[i]; return null; }

  function snapshot(){ return JSON.parse(JSON.stringify(annotations)); }
  function beginAction(){ preActionSnapshot = snapshot(); }
  function commitAction(){
    if(preActionSnapshot){
      undoStack.push(preActionSnapshot);
      if(undoStack.length>50) undoStack.shift();
      redoStack = [];
      preActionSnapshot = null;
      updateUndoRedoBtns();
    }
  }
  function updateUndoRedoBtns(){
    undoBtn.disabled = undoStack.length===0;
    redoBtn.disabled = redoStack.length===0;
  }
  undoBtn.addEventListener('click', function(){
    if(!undoStack.length) return;
    redoStack.push(snapshot());
    annotations = undoStack.pop();
    selectedId = null;
    selectedGroupIds = [];
    redraw(); updateUndoRedoBtns(); updateDeleteBtn();
  });
  redoBtn.addEventListener('click', function(){
    if(!redoStack.length) return;
    undoStack.push(snapshot());
    annotations = redoStack.pop();
    selectedId = null;
    selectedGroupIds = [];
    redraw(); updateUndoRedoBtns(); updateDeleteBtn();
  });
  deleteBtn.addEventListener('click', deleteSelected);
  function deleteSelected(){
    if(!selectedGroupIds.length) return;
    beginAction();
    var arr = pageAnns();
    selectedGroupIds.forEach(function(id){
      var idx = arr.findIndex(function(a){ return a.id===id; });
      if(idx>-1) arr.splice(idx,1);
    });
    selectedId = null;
    selectedGroupIds = [];
    commitAction();
    redraw();
    updateDeleteBtn();
  }
  function updateDeleteBtn(){ deleteBtn.disabled = selectedGroupIds.length===0; }

  document.addEventListener('keydown', function(e){
    if(activeTextEditor) return;
    if(e.key==='Escape' && polygonDraft){ e.preventDefault(); polygonDraft=null; redraw(); return; }
    if(e.key==='Enter' && tool==='polygon' && polygonDraft && polygonDraft.points.length>=3){ e.preventDefault(); finalizePolygon(); return; }
    if((e.key==='Delete'||e.key==='Backspace') && selectedGroupIds.length){ e.preventDefault(); deleteSelected(); }
    if(e.ctrlKey && e.key==='z'){ e.preventDefault(); undoBtn.click(); }
    if(e.ctrlKey && (e.key==='y' || (e.shiftKey && e.key==='Z'))){ e.preventDefault(); redoBtn.click(); }
  });

  function getCanvasCoords(e){
    var rect = overlayCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function hitTest(px, py){
    var arr = pageAnns();
    for(var i=arr.length-1;i>=0;i--){
      var a = arr[i];
      if(a.type==='shape' || a.type==='highlight' || a.type==='brush' || a.type==='polygon' || a.type==='magicfill'){
        if(px>=a.x && px<=a.x+a.w && py>=a.y && py<=a.y+a.h) return a;
      } else if(a.type==='text'){
        var box = textBBox(a);
        if(px>=box.x && px<=box.x+box.w && py>=box.y && py<=box.y+box.h) return a;
      }
    }
    return null;
  }
  var DEFAULT_TEXT_FONT = "'Malgun Gothic','Apple SD Gothic Neo',sans-serif";
  function textFontString(a){
    return (a.bold ? 'bold ' : '') + a.fontSize + 'px ' + (a.fontFamily || DEFAULT_TEXT_FONT);
  }
  function textBBox(a){
    overlayCtx.font = textFontString(a);
    var lines = a.text.split('\n');
    var w = 0;
    lines.forEach(function(l){ w = Math.max(w, overlayCtx.measureText(l).width); });
    var h = lines.length * a.fontSize * 1.3;
    return {x:a.x, y:a.y, w:Math.max(w,20), h:Math.max(h,a.fontSize*1.3)};
  }

  function shapePoints(shapeType, w, h){
    if(shapeType==='triangle'){
      return [[w/2,0],[w,h],[0,h]];
    }
    if(shapeType==='star'){
      var cx=w/2, cy=h/2, outerR=Math.max(Math.min(Math.abs(w),Math.abs(h))/2,0.01), innerR=outerR*0.382;
      var pts=[];
      for(var i=0;i<10;i++){
        var r = (i%2===0)?outerR:innerR;
        var ang = -Math.PI/2 + i*Math.PI/5;
        pts.push([cx+r*Math.cos(ang), cy+r*Math.sin(ang)]);
      }
      return pts;
    }
    return null;
  }

  function drawPolygonOnCtx(ctx, a){
    if(!a.points || a.points.length<3) return;
    ctx.beginPath();
    ctx.moveTo(a.points[0].x, a.points[0].y);
    for(var i=1;i<a.points.length;i++) ctx.lineTo(a.points[i].x, a.points[i].y);
    ctx.closePath();
    if(a.fill){
      var fo = (a.fillOpacity!=null?a.fillOpacity:1);
      if(fo >= 0.99){
        ctx.globalCompositeOperation='source-over';
        ctx.globalAlpha=1;
      } else {
        ctx.globalCompositeOperation='multiply';
        ctx.globalAlpha=fo;
      }
      ctx.fillStyle=a.color;
      ctx.fill();
      ctx.globalCompositeOperation='source-over';
      ctx.globalAlpha=1;
    }
    if(a.showBorder!==false){
      ctx.globalAlpha=1;
      ctx.strokeStyle=a.color;
      ctx.lineWidth=a.strokeWidth;
      ctx.stroke();
    }
  }

  function drawBrushOnCtx(ctx, a){
    if(!a.points || a.points.length<2) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = (a.opacity!=null?a.opacity:1);
    ctx.strokeStyle = a.color;
    ctx.lineWidth = a.strokeWidth;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.points[0].x, a.points[0].y);
    for(var i=1;i<a.points.length;i++) ctx.lineTo(a.points[i].x, a.points[i].y);
    ctx.stroke();
    ctx.restore();
  }

  function computeBrushBBox(a){
    var minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
    a.points.forEach(function(pt){
      minX=Math.min(minX,pt.x); minY=Math.min(minY,pt.y);
      maxX=Math.max(maxX,pt.x); maxY=Math.max(maxY,pt.y);
    });
    var pad = a.strokeWidth/2;
    a.x = minX-pad; a.y = minY-pad;
    a.w = (maxX-minX)+pad*2; a.h = (maxY-minY)+pad*2;
  }

  function drawShapeOnCtx(ctx, a){
    ctx.beginPath();
    if(a.shapeType==='rect'){
      ctx.rect(a.x, a.y, a.w, a.h);
    } else if(a.shapeType==='circle'){
      ctx.ellipse(a.x+a.w/2, a.y+a.h/2, Math.max(Math.abs(a.w/2),0.01), Math.max(Math.abs(a.h/2),0.01), 0, 0, Math.PI*2);
    } else {
      var pts = shapePoints(a.shapeType, a.w, a.h);
      ctx.moveTo(a.x+pts[0][0], a.y+pts[0][1]);
      for(var i=1;i<pts.length;i++) ctx.lineTo(a.x+pts[i][0], a.y+pts[i][1]);
      ctx.closePath();
    }
    if(a.fill){
      var fo = (a.fillOpacity!=null?a.fillOpacity:1);
      if(fo >= 0.99){
        ctx.globalCompositeOperation='source-over';
        ctx.globalAlpha=1;
      } else {
        ctx.globalCompositeOperation='multiply';
        ctx.globalAlpha=fo;
      }
      ctx.fillStyle=a.color;
      ctx.fill();
      ctx.globalCompositeOperation='source-over';
      ctx.globalAlpha=1;
    }
    if(a.showBorder!==false){
      ctx.globalAlpha = 1;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = a.strokeWidth;
      ctx.stroke();
    }
  }

  function attachOverlayEvents(){
    overlayCanvas.addEventListener('mousedown', function(e){
      e.preventDefault();
      var p = getCanvasCoords(e);
      if(tool==='shape'){
        closeTextEditor(true);
        isDrawing = true; drawStart = p;
        tempAnn = { type:'shape', shapeType: currentShapeType, x:p.x, y:p.y, w:0, h:0,
          color: currentColor, strokeWidth: currentStroke, fill: currentFill, fillOpacity: currentFillOpacity, showBorder: currentShowBorder };
      } else if(tool==='highlight'){
        closeTextEditor(true);
        isDrawing = true; drawStart = p;
        tempAnn = { type:'highlightdrag', x:p.x, y:p.y, w:0, h:0 };
      } else if(tool==='brush'){
        closeTextEditor(true);
        isDrawing = true;
        tempAnn = { type:'brush', points: [{x:p.x, y:p.y}], color: currentColor, strokeWidth: currentBrushWidth, opacity: currentBrushOpacity };
      } else if(tool==='polygon'){
        closeTextEditor(true);
        if(!polygonDraft){ polygonDraft = { points: [p] }; }
        else { polygonDraft.points.push(p); }
        redraw();
      } else if(tool==='text'){
        closeTextEditor(true);
        beginAction();
        var ann = { id:'a'+(idCounter++), type:'text', x:p.x, y:p.y, text:'', fontSize: currentFontSize, color: currentColor, fontFamily: currentTextFont, bold: currentTextBold };
        pageAnns().push(ann);
        openTextEditor(ann, true);
      } else if(tool==='magic'){
        closeTextEditor(true);
        var result = performMagicFill(p);
        if(result){
          beginAction();
          var mAnn = { id:'a'+(idCounter++), type:'magicfill', x:result.x, y:result.y, w:result.w, h:result.h,
            dataUrl: result.dataUrl, color: currentColor, opacity: currentMagicOpacity };
          pageAnns().push(mAnn);
          commitAction();
          redraw();
          updateDeleteBtn();
        }
      } else if(tool==='select'){
        var hit = hitTest(p.x, p.y);
        if(hit){
          if(hit.type==='text'){
            selectedId = hit.id;
            selectedGroupIds = [hit.id];
            currentColor = hit.color; currentFontSize = hit.fontSize;
            currentTextFont = hit.fontFamily || DEFAULT_TEXT_FONT; currentTextBold = !!hit.bold;
            beginAction();
            dragMode = 'move';
            dragOffset = { x: p.x-hit.x, y: p.y-hit.y };
          } else if(hit.type==='brush'){
            selectedId = hit.id;
            selectedGroupIds = [hit.id];
            currentColor = hit.color; currentBrushWidth = hit.strokeWidth; currentBrushOpacity = hit.opacity;
            beginAction();
            dragMode = 'move';
            dragOffset = { x: p.x-hit.x, y: p.y-hit.y };
          } else if(hit.type==='polygon'){
            selectedId = hit.id;
            selectedGroupIds = [hit.id];
            currentColor = hit.color; currentStroke = hit.strokeWidth; currentFill = !!hit.fill; currentFillOpacity = (hit.fillOpacity!=null?hit.fillOpacity:1); currentShowBorder = (hit.showBorder!==false);
            beginAction();
            dragMode = 'move';
            dragOffset = { x: p.x-hit.x, y: p.y-hit.y };
          } else if(hit.type==='highlight'){
            selectedId = hit.id;
            selectedGroupIds = hit.group ? pageAnns().filter(function(x){ return x.group===hit.group; }).map(function(x){ return x.id; }) : [hit.id];
            currentColor = hit.color; currentOpacity = hit.opacity;
            beginAction();
            dragMode = 'move';
            dragOffset = { x: p.x-hit.x, y: p.y-hit.y };
          } else if(hit.type==='magicfill'){
            var handleSizeM = 10;
            var overHandleM = (p.x >= hit.x+hit.w-handleSizeM && p.x <= hit.x+hit.w+handleSizeM &&
                               p.y >= hit.y+hit.h-handleSizeM && p.y <= hit.y+hit.h+handleSizeM);
            selectedId = hit.id;
            selectedGroupIds = [hit.id];
            currentColor = hit.color; currentMagicOpacity = (hit.opacity!=null?hit.opacity:1);
            beginAction();
            dragMode = overHandleM ? 'resize' : 'move';
            dragOffset = { x: p.x-hit.x, y: p.y-hit.y };
          } else {
            var handleSize = 10;
            var overHandle = (p.x >= hit.x+hit.w-handleSize && p.x <= hit.x+hit.w+handleSize &&
                               p.y >= hit.y+hit.h-handleSize && p.y <= hit.y+hit.h+handleSize);
            selectedId = hit.id;
            selectedGroupIds = [hit.id];
            currentColor = hit.color;
            currentStroke = hit.strokeWidth; currentFill = !!hit.fill; currentFillOpacity = (hit.fillOpacity!=null?hit.fillOpacity:1); currentShowBorder = (hit.showBorder!==false);
            beginAction();
            dragMode = overHandle ? 'resize' : 'move';
            dragOffset = { x: p.x-hit.x, y: p.y-hit.y };
          }
          syncControlsToSelection();
        } else {
          selectedId = null;
          selectedGroupIds = [];
        }
        redraw();
        updateDeleteBtn();
      }
    });

    overlayCanvas.addEventListener('mousemove', function(e){
      var p = getCanvasCoords(e);
      lastMousePos = p;
      if(tool==='polygon' && polygonDraft){
        redraw();
        return;
      }
      if(isDrawing && tempAnn){
        if(tempAnn.type==='brush'){
          var last = tempAnn.points[tempAnn.points.length-1];
          var dx = p.x-last.x, dy = p.y-last.y;
          if(dx*dx+dy*dy > 4){ tempAnn.points.push({x:p.x, y:p.y}); }
        } else {
          tempAnn.w = p.x - drawStart.x;
          tempAnn.h = p.y - drawStart.y;
        }
        redraw();
      } else if(selectedId && dragMode){
        var ann = findAnnById(selectedId);
        if(!ann) return;
        if(dragMode==='move'){
          var newX = p.x - dragOffset.x;
          var newY = p.y - dragOffset.y;
          if((ann.type==='brush' || ann.type==='polygon') && ann.points){
            var mdx = newX-ann.x, mdy = newY-ann.y;
            ann.points.forEach(function(pt){ pt.x+=mdx; pt.y+=mdy; });
          }
          ann.x = newX;
          ann.y = newY;
        } else if(dragMode==='resize'){
          ann.w = Math.max(6, p.x - ann.x);
          ann.h = Math.max(6, p.y - ann.y);
        }
        redraw();
      }
    });

    overlayCanvas.addEventListener('dblclick', function(e){
      if(tool==='polygon' && polygonDraft){
        e.preventDefault();
        if(polygonDraft.points.length>3){ polygonDraft.points.pop(); }
        finalizePolygon();
        return;
      }
      if(tool!=='select') return;
      var p = getCanvasCoords(e);
      var hit = hitTest(p.x, p.y);
      if(hit && hit.type==='text'){
        beginAction();
        openTextEditor(hit, false);
      }
    });
  }

  function finalizePolygon(){
    if(!polygonDraft || polygonDraft.points.length<3){ polygonDraft = null; redraw(); return; }
    beginAction();
    var ann = { id:'a'+(idCounter++), type:'polygon', points: polygonDraft.points.slice(),
      color: currentColor, strokeWidth: currentStroke, fill: currentFill, fillOpacity: currentFillOpacity, showBorder: currentShowBorder };
    computePolygonBBox(ann);
    pageAnns().push(ann);
    polygonDraft = null;
    commitAction();
    redraw();
    updateDeleteBtn();
  }

  function computePolygonBBox(a){
    var minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
    a.points.forEach(function(pt){
      minX=Math.min(minX,pt.x); minY=Math.min(minY,pt.y);
      maxX=Math.max(maxX,pt.x); maxY=Math.max(maxY,pt.y);
    });
    var pad = (a.showBorder!==false ? a.strokeWidth/2 : 0);
    a.x = minX-pad; a.y = minY-pad;
    a.w = (maxX-minX)+pad*2; a.h = (maxY-minY)+pad*2;
  }

  function performMagicFill(clickPointCss){
    if(!pdfCtx || !pageCssWidth || !pageCssHeight) return null;
    var radius = currentMagicRadius;
    var cropX = Math.max(0, clickPointCss.x - radius);
    var cropY = Math.max(0, clickPointCss.y - radius);
    var cropXEnd = Math.min(pageCssWidth, clickPointCss.x + radius);
    var cropYEnd = Math.min(pageCssHeight, clickPointCss.y + radius);
    var cropW = cropXEnd - cropX, cropH = cropYEnd - cropY;
    if(cropW<=2 || cropH<=2) return null;

    var pxCropX = Math.round(cropX*OUTPUT_SCALE), pxCropY = Math.round(cropY*OUTPUT_SCALE);
    var w = Math.round(cropW*OUTPUT_SCALE), h = Math.round(cropH*OUTPUT_SCALE);
    var imgData;
    try {
      imgData = pdfCtx.getImageData(pxCropX, pxCropY, w, h);
    } catch(err){ console.error(err); return null; }
    var data = imgData.data;

    var startX = Math.round((clickPointCss.x-cropX)*OUTPUT_SCALE);
    var startY = Math.round((clickPointCss.y-cropY)*OUTPUT_SCALE);
    startX = Math.max(0, Math.min(w-1, startX));
    startY = Math.max(0, Math.min(h-1, startY));

    function pixelRGB(x,y){
      var idx = (y*w+x)*4;
      if(data[idx+3]<10) return [255,255,255];
      return [data[idx], data[idx+1], data[idx+2]];
    }
    var startColor = pixelRGB(startX,startY);
    var sr=startColor[0], sg=startColor[1], sb=startColor[2];
    var tolerance = currentMagicThreshold;
    var tolSq = tolerance*tolerance;

    function withinTolerance(x,y){
      var idx = (y*w+x)*4;
      var r,g,b;
      if(data[idx+3]<10){ r=255; g=255; b=255; } else { r=data[idx]; g=data[idx+1]; b=data[idx+2]; }
      var dr=r-sr, dg=g-sg, db=b-sb;
      return (dr*dr+dg*dg+db*db) <= tolSq;
    }

    var visited = new Uint8Array(w*h);
    var stack = [startY*w+startX];
    visited[startY*w+startX] = 1;
    var maxPixels = 450000;
    var count = 0;
    var dx = [-1,0,1,-1,1,-1,0,1];
    var dy = [-1,-1,-1,0,0,1,1,1];
    while(stack.length && count<maxPixels){
      var cur = stack.pop();
      count++;
      var cy = (cur/w)|0, cx = cur - cy*w;
      for(var di=0; di<8; di++){
        var nx = cx+dx[di], ny = cy+dy[di];
        if(nx<0||ny<0||nx>=w||ny>=h) continue;
        var nidx = ny*w+nx;
        if(visited[nidx]) continue;
        if(withinTolerance(nx,ny)){
          visited[nidx]=1;
          stack.push(nidx);
        }
      }
    }
    if(count<3) return null;

    var maskData = new Uint8ClampedArray(w*h*4);
    for(var i=0;i<w*h;i++){
      if(visited[i]){
        maskData[i*4]=255; maskData[i*4+1]=255; maskData[i*4+2]=255; maskData[i*4+3]=255;
      }
    }
    var maskCanvas = document.createElement('canvas');
    maskCanvas.width=w; maskCanvas.height=h;
    var mctx = maskCanvas.getContext('2d');
    mctx.putImageData(new ImageData(maskData, w, h), 0, 0);

    return { x:cropX, y:cropY, w:cropW, h:cropH, dataUrl: maskCanvas.toDataURL('image/png') };
  }

  var magicImageCache = {};

  function drawMagicFillOnCtx(ctx, a){
    var entry = magicImageCache[a.id];
    if(!entry){
      entry = { maskImg: new Image(), recolored: null };
      magicImageCache[a.id] = entry;
      entry.maskImg.onload = function(){ redraw(); };
      entry.maskImg.src = a.dataUrl;
      return;
    }
    if(!entry.maskImg.complete || entry.maskImg.naturalWidth===0) return;
    if(!entry.recolored || entry.recolored.color!==a.color || entry.recolored.opacity!==a.opacity){
      var off = document.createElement('canvas');
      off.width = entry.maskImg.naturalWidth;
      off.height = entry.maskImg.naturalHeight;
      var octx = off.getContext('2d');
      octx.globalAlpha = (a.opacity!=null?a.opacity:1);
      octx.drawImage(entry.maskImg, 0, 0);
      octx.globalAlpha = 1;
      octx.globalCompositeOperation = 'source-atop';
      octx.fillStyle = a.color;
      octx.fillRect(0,0,off.width,off.height);
      entry.recolored = { canvas: off, color: a.color, opacity: a.opacity };
    }
    ctx.drawImage(entry.recolored.canvas, a.x, a.y, a.w, a.h);
  }

  function loadImageAsync(src){
    return new Promise(function(resolve, reject){
      var img = new Image();
      img.onload = function(){ resolve(img); };
      img.onerror = reject;
      img.src = src;
    });
  }

  function dataUrlToBytes(dataUrl){
    var base64 = dataUrl.split(',')[1];
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for(var k=0;k<binary.length;k++) bytes[k] = binary.charCodeAt(k);
    return bytes;
  }

  window.addEventListener('mouseup', function(){
    if(isDrawing && tempAnn){
      if(tempAnn.type==='brush'){
        if(tempAnn.points.length>1){
          beginAction();
          tempAnn.id = 'a'+(idCounter++);
          computeBrushBBox(tempAnn);
          pageAnns().push(tempAnn);
          commitAction();
        }
      } else if(tempAnn.type==='highlightdrag'){
        commitHighlightDrag(tempAnn);
      } else {
        var a = tempAnn;
        if(a.w<0){ a.x += a.w; a.w = -a.w; }
        if(a.h<0){ a.y += a.h; a.h = -a.h; }
        if(a.w>3 && a.h>3){
          beginAction();
          a.id = 'a'+(idCounter++);
          pageAnns().push(a);
          commitAction();
        }
      }
      isDrawing = false; tempAnn = null; drawStart = null;
      redraw();
    }
    if(dragMode){ commitAction(); dragMode = null; dragOffset = null; }
  });

  function commitHighlightDrag(rect){
    if(!textLayerDiv || !pageWrap) return;
    var rx = rect.x, ry = rect.y, rw = rect.w, rh = rect.h;
    if(rw<0){ rx += rw; rw = -rw; }
    if(rh<0){ ry += rh; rh = -rh; }
    if(rw<6 && rh<6){ rx -= 10; ry -= 10; rw = 20; rh = 20; }
    var wrapRect = pageWrap.getBoundingClientRect();
    var spans = textLayerDiv.querySelectorAll('span');
    if(!spans.length) return;
    var groupId = 'g'+(idCounter++);
    var added = false;
    beginAction();
    for(var i=0;i<spans.length;i++){
      var r = spans[i].getBoundingClientRect();
      if(r.width<1 || r.height<1) continue;
      var sx = r.left - wrapRect.left, sy = r.top - wrapRect.top, sw = r.width, sh = r.height;
      var intersects = sx < rx+rw && sx+sw > rx && sy < ry+rh && sy+sh > ry;
      if(!intersects) continue;
      pageAnns().push({ id:'a'+(idCounter++), type:'highlight', x:sx, y:sy, w:sw, h:sh, color: currentColor, opacity: currentOpacity, group: groupId });
      added = true;
    }
    if(added) commitAction(); else preActionSnapshot = null;
    updateDeleteBtn();
  }

  function syncControlsToSelection(){
    var ann = findAnnById(selectedId);
    if(!ann) return;
    document.querySelectorAll('.pme-swatch').forEach(function(s){
      s.classList.toggle('active', s.getAttribute('data-color')===ann.color);
    });
    if(ann.type==='shape'){ strokeInput.value = ann.strokeWidth; fillCheckbox.checked = !!ann.fill; fillOpacityInput.value = Math.round((ann.fillOpacity!=null?ann.fillOpacity:1)*100); showBorderCheckbox.checked = (ann.showBorder!==false); }
    if(ann.type==='highlight'){ opacityInput.value = Math.round(ann.opacity*100); }
    if(ann.type==='text'){ fontSizeInput.value = ann.fontSize; textFontSelect.value = ann.fontFamily || DEFAULT_TEXT_FONT; textBoldCheckbox.checked = !!ann.bold; }
    if(ann.type==='brush'){ brushWidthInput.value = ann.strokeWidth; brushOpacityInput.value = Math.round((ann.opacity!=null?ann.opacity:1)*100); }
    if(ann.type==='polygon'){ strokeInput.value = ann.strokeWidth; fillCheckbox.checked = !!ann.fill; fillOpacityInput.value = Math.round((ann.fillOpacity!=null?ann.fillOpacity:1)*100); showBorderCheckbox.checked = (ann.showBorder!==false); }
    if(ann.type==='magicfill'){ magicOpacityInput.value = Math.round((ann.opacity!=null?ann.opacity:1)*100); }
  }

  function openTextEditor(ann, isNew){
    closeTextEditor(false);
    var ta = document.createElement('textarea');
    ta.className = 'pme-text-editor';
    ta.style.left = ann.x + 'px';
    ta.style.top = ann.y + 'px';
    ta.style.font = textFontString(ann);
    ta.style.color = ann.color;
    ta.value = ann.text;
    ta.rows = 1;
    pageWrap.appendChild(ta);
    activeTextEditor = { el: ta, ann: ann, isNew: isNew };
    ta.focus();
    ta.addEventListener('input', function(){
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 'px';
      var tmpW = Math.max(60, ta.scrollWidth);
      ta.style.width = tmpW + 'px';
    });
    ta.addEventListener('blur', function(){ closeTextEditor(true); });
    ta.addEventListener('keydown', function(e){
      if(e.key==='Escape'){ e.preventDefault(); closeTextEditor(true); }
    });
  }

  function closeTextEditor(commit){
    if(!activeTextEditor) return;
    var info = activeTextEditor;
    activeTextEditor = null;
    var text = info.el.value;
    if(info.el.parentNode) info.el.parentNode.removeChild(info.el);
    if(commit){
      info.ann.text = text;
      if(!text.trim()){
        var arr = pageAnns();
        var idx = arr.findIndex(function(a){ return a.id===info.ann.id; });
        if(idx>-1) arr.splice(idx,1);
        preActionSnapshot = null;
      } else {
        commitAction();
        selectedId = info.ann.id;
        selectedGroupIds = [info.ann.id];
      }
    } else {
      if(info.isNew){
        var arr2 = pageAnns();
        var idx2 = arr2.findIndex(function(a){ return a.id===info.ann.id; });
        if(idx2>-1) arr2.splice(idx2,1);
      }
      preActionSnapshot = null;
    }
    redraw();
    updateDeleteBtn();
  }

  function drawAnn(ctx, a, isSelected, isPrimary){
    if(a.type==='highlightdrag'){
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = currentColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5,4]);
      ctx.strokeRect(a.x, a.y, a.w, a.h);
      ctx.setLineDash([]);
      ctx.globalAlpha = currentOpacity*0.5;
      ctx.fillStyle = currentColor;
      ctx.fillRect(a.x, a.y, a.w, a.h);
      ctx.restore();
      return;
    }
    if(a.type==='shape'){
      drawShapeOnCtx(ctx, a);
    } else if(a.type==='highlight'){
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = a.opacity;
      ctx.fillStyle = a.color;
      ctx.fillRect(a.x, a.y, a.w, a.h);
      ctx.restore();
    } else if(a.type==='brush'){
      drawBrushOnCtx(ctx, a);
    } else if(a.type==='polygon'){
      drawPolygonOnCtx(ctx, a);
    } else if(a.type==='magicfill'){
      drawMagicFillOnCtx(ctx, a);
    } else if(a.type==='text'){
      ctx.globalAlpha = 1;
      ctx.font = textFontString(a);
      ctx.fillStyle = a.color;
      ctx.textBaseline = 'top';
      var lines = a.text.split('\n');
      lines.forEach(function(line, idx){ ctx.fillText(line, a.x, a.y + idx*(a.fontSize*1.3)); });
    }
    if(isSelected){
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#0F9488';
      ctx.lineWidth = 1;
      ctx.setLineDash([4,3]);
      var box = a.type==='text' ? textBBox(a) : {x:a.x,y:a.y,w:a.w,h:a.h};
      ctx.strokeRect(box.x-3, box.y-3, box.w+6, box.h+6);
      ctx.setLineDash([]);
      if(isPrimary && a.type!=='text' && a.type!=='brush' && a.type!=='polygon'){
        ctx.fillStyle = '#0F9488';
        ctx.fillRect(a.x+a.w-4, a.y+a.h-4, 8, 8);
      }
      ctx.restore();
    }
  }

  function redraw(){
    if(!overlayCtx) return;
    overlayCtx.clearRect(0,0,pageCssWidth, pageCssHeight);
    var arr = pageAnns();
    arr.forEach(function(a){ drawAnn(overlayCtx, a, selectedGroupIds.indexOf(a.id)>=0, a.id===selectedId); });
    if(tempAnn){
      var t = Object.assign({}, tempAnn);
      if(t.w<0){ t.x += t.w; t.w=-t.w; }
      if(t.h<0){ t.y += t.h; t.h=-t.h; }
      drawAnn(overlayCtx, t, false);
    }
    if(polygonDraft && polygonDraft.points.length>0){
      overlayCtx.save();
      overlayCtx.globalAlpha = 1;
      overlayCtx.strokeStyle = currentColor;
      overlayCtx.lineWidth = Math.max(1, currentStroke);
      overlayCtx.setLineDash([5,4]);
      overlayCtx.beginPath();
      overlayCtx.moveTo(polygonDraft.points[0].x, polygonDraft.points[0].y);
      for(var pdi=1; pdi<polygonDraft.points.length; pdi++){ overlayCtx.lineTo(polygonDraft.points[pdi].x, polygonDraft.points[pdi].y); }
      overlayCtx.lineTo(lastMousePos.x, lastMousePos.y);
      overlayCtx.stroke();
      overlayCtx.setLineDash([]);
      overlayCtx.fillStyle = currentColor;
      polygonDraft.points.forEach(function(pt){
        overlayCtx.beginPath();
        overlayCtx.arc(pt.x, pt.y, 3, 0, Math.PI*2);
        overlayCtx.fill();
      });
      overlayCtx.restore();
    }
  }

  function hexToRgbLib(hex){
    var r = parseInt(hex.substr(1,2),16)/255;
    var g = parseInt(hex.substr(3,2),16)/255;
    var b = parseInt(hex.substr(5,2),16)/255;
    return PDFLib.rgb(r,g,b);
  }

  function svgPathFromPoints(pts){
    var d = 'M ' + pts[0][0].toFixed(2) + ' ' + pts[0][1].toFixed(2);
    for(var i=1;i<pts.length;i++) d += ' L ' + pts[i][0].toFixed(2) + ' ' + pts[i][1].toFixed(2);
    d += ' Z';
    return d;
  }

  function applyFillToOpts(opts, a){
    var fo = (a.fillOpacity!=null?a.fillOpacity:1);
    opts.color = hexToRgbLib(a.color);
    opts.opacity = fo;
    if(fo < 0.99 && PDFLib.BlendMode && PDFLib.BlendMode.Multiply){ opts.blendMode = PDFLib.BlendMode.Multiply; }
  }

  function scaleUpDocument(srcDoc, factor){
    return PDFLib.PDFDocument.create().then(function(outDoc){
      var srcPages = srcDoc.getPages();
      var chain = Promise.resolve();
      srcPages.forEach(function(srcPage){
        chain = chain.then(function(){
          return outDoc.embedPage(srcPage).then(function(embedded){
            var size = srcPage.getSize();
            var newPage = outDoc.addPage([size.width*factor, size.height*factor]);
            newPage.drawPage(embedded, { x:0, y:0, xScale: factor, yScale: factor });
          });
        });
      });
      return chain.then(function(){ return outDoc; });
    });
  }

  function buildAnnotatedPdfLibDoc(){
    return PDFLib.PDFDocument.load(pdfBytesOriginal).then(function(pdfLibDoc){
      var pages = pdfLibDoc.getPages();
      var chain = Promise.resolve();
      pages.forEach(function(page, i){
        chain = chain.then(function(){
          var pageNum = i+1;
          var anns = annotations[pageNum] || [];
          var size = page.getSize();
          var pw = size.width, ph = size.height;
          anns.forEach(function(a){
            if(a.type==='shape'){
              var xPt = a.x/editScale, wPt = a.w/editScale, hPt = a.h/editScale;
              var yPtBottom = ph - (a.y+a.h)/editScale;
              var yPtTop = yPtBottom + hPt;
              if(a.shapeType==='rect'){
                var opts = { x:xPt, y:yPtBottom, width:wPt, height:hPt };
                if(a.showBorder!==false){ opts.borderColor = hexToRgbLib(a.color); opts.borderWidth = a.strokeWidth; }
                if(a.fill){ applyFillToOpts(opts, a); }
                page.drawRectangle(opts);
              } else if(a.shapeType==='circle'){
                var eopts = { x:xPt+wPt/2, y:yPtBottom+hPt/2, xScale: wPt/2, yScale: hPt/2 };
                if(a.showBorder!==false){ eopts.borderColor = hexToRgbLib(a.color); eopts.borderWidth = a.strokeWidth; }
                if(a.fill){ applyFillToOpts(eopts, a); }
                page.drawEllipse(eopts);
              } else {
                var pts = shapePoints(a.shapeType, wPt, hPt);
                var pathStr = svgPathFromPoints(pts);
                var sopts = { x:xPt, y:yPtTop, scale:1 };
                if(a.showBorder!==false){ sopts.borderColor = hexToRgbLib(a.color); sopts.borderWidth = a.strokeWidth; }
                if(a.fill){ applyFillToOpts(sopts, a); }
                page.drawSvgPath(pathStr, sopts);
              }
            } else if(a.type==='highlight'){
              var xPt2 = a.x/editScale, wPt2 = a.w/editScale, hPt2 = a.h/editScale;
              var yPt2 = ph - (a.y+a.h)/editScale;
              var hlOpts = { x:xPt2, y:yPt2, width:wPt2, height:hPt2, color: hexToRgbLib(a.color), opacity: a.opacity, borderWidth: 0 };
              if(PDFLib.BlendMode && PDFLib.BlendMode.Multiply){ hlOpts.blendMode = PDFLib.BlendMode.Multiply; }
              page.drawRectangle(hlOpts);
            } else if(a.type==='brush' && a.points && a.points.length>1){
              var brOpacity = (a.opacity!=null?a.opacity:1);
              var brOpts = { thickness: a.strokeWidth/editScale, color: hexToRgbLib(a.color), opacity: brOpacity };
              if(PDFLib.LineCapStyle){ brOpts.lineCap = PDFLib.LineCapStyle.Butt; }
              if(brOpacity < 0.99 && PDFLib.BlendMode && PDFLib.BlendMode.Multiply){ brOpts.blendMode = PDFLib.BlendMode.Multiply; }
              for(var bi=0; bi<a.points.length-1; bi++){
                var bp1 = a.points[bi], bp2 = a.points[bi+1];
                var lineOpts = { start: { x: bp1.x/editScale, y: ph-bp1.y/editScale }, end: { x: bp2.x/editScale, y: ph-bp2.y/editScale } };
                for(var lk in brOpts){ lineOpts[lk] = brOpts[lk]; }
                page.drawLine(lineOpts);
              }
            } else if(a.type==='polygon' && a.points && a.points.length>=3){
              var pXPt = a.x/editScale, pWPt = a.w/editScale, pHPt = a.h/editScale;
              var pYPtBottom = ph - (a.y+a.h)/editScale;
              var pYPtTop = pYPtBottom + pHPt;
              var localPts = a.points.map(function(pt){ return [ (pt.x-a.x)/editScale, (pt.y-a.y)/editScale ]; });
              var polyPathStr = svgPathFromPoints(localPts);
              var popts = { x:pXPt, y:pYPtTop, scale:1 };
              if(a.showBorder!==false){ popts.borderColor = hexToRgbLib(a.color); popts.borderWidth = a.strokeWidth; }
              if(a.fill){ applyFillToOpts(popts, a); }
              page.drawSvgPath(polyPathStr, popts);
            }
          });
          var textAnns = anns.filter(function(a){ return a.type==='text' && a.text && a.text.trim().length>0; });
          var magicAnns = anns.filter(function(a){ return a.type==='magicfill'; });
          var magicPromise = Promise.resolve();
          if(textAnns.length>0 || magicAnns.length>0){
            magicPromise = pdfDoc.getPage(pageNum).then(function(jsPage){
              var viewport = jsPage.getViewport({scale: editScale});
              var m = viewport.transform;
              var a=m[0], b=m[1], c=m[2], d=m[3], e=m[4], f=m[5];
              var det = a*d - b*c;
              var A = d/det, C = -c/det, E = (c*f - d*e)/det;
              var B = -b/det, D = a/det, F = (b*e - a*f)/det;
              var Q = 3;
              var off = document.createElement('canvas');
              off.width = Math.max(1, Math.round(pw*Q));
              off.height = Math.max(1, Math.round(ph*Q));
              var octx = off.getContext('2d');
              octx.setTransform(Q*A, -Q*B, Q*C, -Q*D, Q*E, ph*Q - Q*F);

              var loadChain = Promise.resolve();
              magicAnns.forEach(function(mAnn){
                loadChain = loadChain.then(function(){
                  return loadImageAsync(mAnn.dataUrl).then(function(img){
                    var tmp = document.createElement('canvas');
                    tmp.width = img.naturalWidth; tmp.height = img.naturalHeight;
                    var tctx = tmp.getContext('2d');
                    tctx.globalAlpha = (mAnn.opacity!=null?mAnn.opacity:1);
                    tctx.drawImage(img, 0, 0);
                    tctx.globalAlpha = 1;
                    tctx.globalCompositeOperation = 'source-atop';
                    tctx.fillStyle = mAnn.color;
                    tctx.fillRect(0,0,tmp.width,tmp.height);
                    octx.drawImage(tmp, mAnn.x, mAnn.y, mAnn.w, mAnn.h);
                  });
                });
              });
              return loadChain.then(function(){
                textAnns.forEach(function(t){
                  octx.font = (t.bold ? 'bold ' : '') + t.fontSize + 'px ' + (t.fontFamily || DEFAULT_TEXT_FONT);
                  octx.fillStyle = t.color;
                  octx.textBaseline = 'top';
                  var lines = t.text.split('\n');
                  lines.forEach(function(line, idx){ octx.fillText(line, t.x, t.y + idx*(t.fontSize*1.3)); });
                });
                var dataUrl = off.toDataURL('image/png');
                var bytes = dataUrlToBytes(dataUrl);
                return pdfLibDoc.embedPng(bytes).then(function(pngImage){
                  page.drawImage(pngImage, {x:0, y:0, width:pw, height:ph});
                });
              });
            });
          }
          return magicPromise.then(function(){
            if(pageRotations[pageNum]){
              var curRot = page.getRotation().angle || 0;
              page.setRotation(PDFLib.degrees(((curRot + pageRotations[pageNum]) % 360 + 360) % 360));
            }
          });
        });
      });
      return chain.then(function(){ return pdfLibDoc; });
    });
  }

  exportBtn.addEventListener('click', function(){
    closeTextEditor(true);
    if(!pdfBytesOriginal){ return; }
    exportBtn.disabled = true;
    var origLabel = exportBtn.innerHTML;
    exportBtn.innerHTML = '내보내는 중...';
    buildAnnotatedPdfLibDoc().then(function(pdfLibDoc){
      var factor = parseFloat(exportScaleSelect.value) || 1;
      if(factor === 1){ return pdfLibDoc.save(); }
      return scaleUpDocument(pdfLibDoc, factor).then(function(outDoc){ return outDoc.save(); });
    }).then(function(outBytes){
      var scaleTag = (parseFloat(exportScaleSelect.value)!==1) ? ('_' + Math.round(parseFloat(exportScaleSelect.value)*100) + 'pct') : '';
      var suggestedName = fileNameBase + '_edited' + scaleTag + '.pdf';
      return saveFileWithPicker(outBytes, suggestedName, 'application/pdf', 'pdf');
    }).then(function(){
      exportBtn.disabled = false;
      exportBtn.innerHTML = origLabel;
    }).catch(function(err){
      console.error(err);
      exportBtn.disabled = false;
      exportBtn.innerHTML = origLabel;
      alert('내보내기 중 오류가 발생했습니다.');
    });
  });

  function downloadBytes(bytes, filename, mime){
    var blob = new Blob([bytes], {type: mime});
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 2000);
  }

  function saveFileWithPicker(bytes, suggestedName, mime, extension){
    function fallbackPrompt(){
      var name = prompt('저장할 파일 이름을 입력하세요', suggestedName);
      if(name===null) return false;
      if(name) name = name.trim();
      if(!name) name = suggestedName;
      var lower = name.toLowerCase();
      if(lower.slice(-(extension.length+1)) !== ('.'+extension)){
        name = name + '.' + extension;
      }
      downloadBytes(bytes, name, mime);
      return true;
    }
    if(window.showSaveFilePicker){
      var acceptObj = {};
      acceptObj[mime] = ['.'+extension];
      return window.showSaveFilePicker({
        suggestedName: suggestedName,
        types: [{ description: extension.toUpperCase()+' file', accept: acceptObj }]
      }).then(function(handle){
        return handle.createWritable().then(function(writable){
          return writable.write(bytes).then(function(){ return writable.close(); });
        });
      }).then(function(){
        return true;
      }).catch(function(err){
        if(err && err.name==='AbortError') return false;
        console.error(err);
        return fallbackPrompt();
      });
    }
    return Promise.resolve(fallbackPrompt());
  }

  function getSelectedPageNumbers(){
    return pageOrder.filter(function(n){ return pageManagerSelection[n]; });
  }

  function syncPageOrder(){
    var have = {};
    pageOrder = pageOrder.filter(function(n){ return n>=1 && n<=numPages; });
    pageOrder.forEach(function(n){ have[n]=true; });
    for(var n=1;n<=numPages;n++){ if(!have[n]) pageOrder.push(n); }
  }

  function openPageManager(){
    if(!pdfDoc) return;
    closeTextEditor(true);
    syncPageOrder();
    modalHeaderCount.textContent = '총 ' + numPages + '페이지';
    modalBackdrop.style.display = 'flex';
    renderModalGrid();
  }
  function closePageManager(){
    modalBackdrop.style.display = 'none';
    if(pdfDoc){
      var curPos = pageOrder.indexOf(currentPage)+1;
      if(curPos<1) curPos = 1;
      pageJumpInput.value = curPos;
      pageJumpInput.max = numPages;
      pageTotalEl.textContent = numPages;
      prevPageBtn.disabled = curPos<=1;
      nextPageBtn.disabled = curPos>=numPages;
    }
  }
  pageManagerBtn.addEventListener('click', openPageManager);
  modalClose.addEventListener('click', closePageManager);
  modalBackdrop.addEventListener('click', function(e){ if(e.target===modalBackdrop) closePageManager(); });

  var modalCardMap = {};
  var dragState = null;
  var justDragged = false;

  function attachCardDrag(card, pageNum){
    card.addEventListener('pointerdown', function(e){
      if(e.target.type==='checkbox') return;
      if(e.target.closest && e.target.closest('.pme-order-btn')) return;
      if(e.target.closest && e.target.closest('.pme-rotate-btn')) return;
      if(e.button!==undefined && e.button!==0) return;
      dragState = { pageNum: pageNum, moved: false, startX: e.clientX, startY: e.clientY };
      getMoveGroup(pageNum).forEach(function(n){
        var entry = modalCardMap[n];
        if(entry) entry.card.classList.add('dragging');
      });
    });
  }

  document.addEventListener('pointermove', function(e){
    if(!dragState) return;
    var pageNum = dragState.pageNum;
    var dx = e.clientX-dragState.startX, dy = e.clientY-dragState.startY;
    if(Math.abs(dx)+Math.abs(dy) > 6) dragState.moved = true;
    if(!dragState.moved) return;
    var groupPages = getMoveGroup(pageNum);
    var groupSet = {};
    groupPages.forEach(function(n){ groupSet[n]=true; });
    var targetPageNum = null;
    for(var pn in modalCardMap){
      var pnNum = parseInt(pn,10);
      if(groupSet[pnNum]) continue;
      var r = modalCardMap[pn].card.getBoundingClientRect();
      if(e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom){
        targetPageNum = pnNum;
        break;
      }
    }
    if(targetPageNum!==null){
      var withoutGroup = pageOrder.filter(function(n){ return !groupSet[n]; });
      var insertAt = withoutGroup.indexOf(targetPageNum);
      if(insertAt!==-1) insertGroupAt(groupPages, insertAt);
    }
  });
  ['pointerup','pointercancel'].forEach(function(evtName){
    document.addEventListener(evtName, function(e){
      if(!dragState) return;
      getMoveGroup(dragState.pageNum).forEach(function(n){
        var entry = modalCardMap[n];
        if(entry) entry.card.classList.remove('dragging');
      });
      if(dragState.moved){ justDragged = true; }
      dragState = null;
    });
  });

  function getMoveGroup(pageNum){
    if(pageManagerSelection[pageNum]){
      var g = pageOrder.filter(function(n){ return pageManagerSelection[n]; });
      if(g.length>1 && g.length<pageOrder.length) return g;
    }
    return [pageNum];
  }

  function insertGroupAt(groupPages, insertIdxInWithoutGroup){
    var groupSet = {};
    groupPages.forEach(function(n){ groupSet[n]=true; });
    var withoutGroup = pageOrder.filter(function(n){ return !groupSet[n]; });
    var idx = Math.max(0, Math.min(withoutGroup.length, insertIdxInWithoutGroup));
    var newOrder = withoutGroup.slice(0,idx).concat(groupPages, withoutGroup.slice(idx));
    var changed = newOrder.join(',') !== pageOrder.join(',');
    pageOrder = newOrder;
    if(changed) reflowModalGrid();
    return changed;
  }

  function movePageOrder(pageNum, direction){
    var groupPages = getMoveGroup(pageNum);
    var groupSet = {};
    groupPages.forEach(function(n){ groupSet[n]=true; });
    var blockStart = -1;
    for(var i=0;i<pageOrder.length;i++){ if(groupSet[pageOrder[i]]){ blockStart=i; break; } }
    if(blockStart===-1) return;
    var nonGroupBefore = 0;
    for(var j=0;j<blockStart;j++){ if(!groupSet[pageOrder[j]]) nonGroupBefore++; }
    insertGroupAt(groupPages, nonGroupBefore + direction);
  }

  function reflowModalGrid(){
    var savedScrollTop = modalGrid.scrollTop;
    var savedScrollLeft = modalGrid.scrollLeft;
    pageOrder.forEach(function(pageNum, idx){
      var entry = modalCardMap[pageNum];
      if(!entry) return;
      if(modalGrid.children[idx] !== entry.card){
        modalGrid.appendChild(entry.card);
      }
      entry.badge.value = idx+1;
      entry.badge.max = String(pageOrder.length);
      entry.prevBtn.disabled = (idx===0);
      entry.nextBtn.disabled = (idx===pageOrder.length-1);
    });
    modalGrid.scrollTop = savedScrollTop;
    modalGrid.scrollLeft = savedScrollLeft;
  }

  function renderModalGrid(){
    modalGrid.innerHTML = '';
    modalStatus.textContent = '';
    modalHeaderCount.textContent = '총 ' + numPages + '페이지';
    modalCardMap = {};
    pageOrder.forEach(function(pageNum, idx){
      if(pageManagerSelection[pageNum]===undefined) pageManagerSelection[pageNum] = true;
      var card = document.createElement('div');
      card.className = 'pme-modal-page' + (pageManagerSelection[pageNum] ? ' selected' : '');
      var thumbCanvas = document.createElement('canvas');
      card.appendChild(thumbCanvas);

      var orderRow = document.createElement('div');
      orderRow.className = 'pme-modal-order-row';
      var prevBtn = document.createElement('button');
      prevBtn.type = 'button'; prevBtn.className = 'pme-order-btn'; prevBtn.textContent = '◀';
      prevBtn.disabled = (idx===0);
      var badge = document.createElement('input');
      badge.type = 'number'; badge.min = '1'; badge.max = String(pageOrder.length);
      badge.className = 'pme-order-badge'; badge.value = idx+1;
      var nextBtn = document.createElement('button');
      nextBtn.type = 'button'; nextBtn.className = 'pme-order-btn'; nextBtn.textContent = '▶';
      nextBtn.disabled = (idx===pageOrder.length-1);
      orderRow.appendChild(prevBtn); orderRow.appendChild(badge); orderRow.appendChild(nextBtn);
      card.appendChild(orderRow);

      var rotateRow = document.createElement('div');
      rotateRow.className = 'pme-rotate-row';
      var rotateCcwBtn = document.createElement('button');
      rotateCcwBtn.type = 'button'; rotateCcwBtn.className = 'pme-rotate-btn'; rotateCcwBtn.title = '왼쪽으로 회전';
      rotateCcwBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-2"/></svg><span>회전</span>';
      var rotateCwBtn = document.createElement('button');
      rotateCwBtn.type = 'button'; rotateCwBtn.className = 'pme-rotate-btn'; rotateCwBtn.title = '오른쪽으로 회전';
      rotateCwBtn.innerHTML = '<span>회전</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h2"/></svg>';
      rotateRow.appendChild(rotateCcwBtn); rotateRow.appendChild(rotateCwBtn);
      card.appendChild(rotateRow);

      rotateCcwBtn.addEventListener('click', function(e){ e.stopPropagation(); rotatePageGroup(pageNum, -90); });
      rotateCwBtn.addEventListener('click', function(e){ e.stopPropagation(); rotatePageGroup(pageNum, 90); });
      rotateCcwBtn.addEventListener('pointerdown', function(e){ e.stopPropagation(); });
      rotateCwBtn.addEventListener('pointerdown', function(e){ e.stopPropagation(); });

      var label = document.createElement('div');
      label.className = 'pme-modal-page-label';
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = pageManagerSelection[pageNum];
      label.appendChild(checkbox);
      var span = document.createElement('span');
      span.textContent = pageNum + ' 페이지';
      label.appendChild(span);
      card.appendChild(label);
      modalGrid.appendChild(card);

      modalCardMap[pageNum] = { card: card, badge: badge, prevBtn: prevBtn, nextBtn: nextBtn };
      attachCardDrag(card, pageNum);

      function toggle(){
        pageManagerSelection[pageNum] = !pageManagerSelection[pageNum];
        checkbox.checked = pageManagerSelection[pageNum];
        card.classList.toggle('selected', pageManagerSelection[pageNum]);
      }
      card.addEventListener('click', function(e){
        if(justDragged){ justDragged = false; return; }
        if(e.target===checkbox || e.target===prevBtn || e.target===nextBtn || e.target===badge) return;
        if(e.target.closest && e.target.closest('.pme-rotate-btn')) return;
        toggle();
      });
      checkbox.addEventListener('change', function(){
        pageManagerSelection[pageNum] = checkbox.checked;
        card.classList.toggle('selected', checkbox.checked);
      });
      prevBtn.addEventListener('click', function(e){ e.stopPropagation(); movePageOrder(pageNum, -1); });
      nextBtn.addEventListener('click', function(e){ e.stopPropagation(); movePageOrder(pageNum, 1); });
      badge.addEventListener('click', function(e){ e.stopPropagation(); badge.select(); });
      badge.addEventListener('pointerdown', function(e){ e.stopPropagation(); });
      function jumpToOrderPosition(){
        var target = parseInt(badge.value, 10);
        if(isNaN(target)) target = pageOrder.indexOf(pageNum)+1;
        target = Math.max(1, Math.min(pageOrder.length, target));
        var groupPages = getMoveGroup(pageNum);
        var changed = insertGroupAt(groupPages, target-1);
        if(!changed){ badge.value = pageOrder.indexOf(pageNum)+1; }
      }
      badge.addEventListener('keydown', function(e){
        if(e.key==='Enter'){ e.preventDefault(); jumpToOrderPosition(); badge.blur(); }
      });
      badge.addEventListener('blur', jumpToOrderPosition);

      renderThumbnail(pageNum, thumbCanvas);
    });
  }

  function renderThumbnail(pageNum, thumbCanvas){
    pdfDoc.getPage(pageNum).then(function(page){
      var vp1 = page.getViewport({scale:1});
      var thumbScale = 640/vp1.width;
      var totalRotation = (((page.rotate||0) + (pageRotations[pageNum]||0)) % 360 + 360) % 360;
      var vp = page.getViewport({scale: thumbScale, rotation: totalRotation});
      thumbCanvas.width = vp.width; thumbCanvas.height = vp.height;
      var tctx = thumbCanvas.getContext('2d');
      page.render({canvasContext: tctx, viewport: vp}).promise.then(function(){
        if(pageRotations[pageNum]){ return; }
        var anns = annotations[pageNum] || [];
        if(anns.length){
          var scaleRatio = thumbScale/editScale;
          tctx.save();
          tctx.scale(scaleRatio, scaleRatio);
          anns.forEach(function(a){ drawAnn(tctx, a, false); });
          tctx.restore();
        }
      });
    });
  }

  function rotatePageGroup(pageNum, delta){
    var groupPages = getMoveGroup(pageNum);
    groupPages.forEach(function(n){
      var cur = pageRotations[n] || 0;
      pageRotations[n] = ((cur + delta) % 360 + 360) % 360;
      var entry = modalCardMap[n];
      if(entry){ renderThumbnail(n, entry.card.querySelector('canvas')); }
    });
  }

  resetOrderBtn.addEventListener('click', function(){
    pageOrder = [];
    for(var n=1;n<=numPages;n++) pageOrder.push(n);
    renderModalGrid();
  });


  selectAllBtn.addEventListener('click', function(){
    for(var n=1;n<=numPages;n++) pageManagerSelection[n]=true;
    renderModalGrid();
  });
  selectNoneBtn.addEventListener('click', function(){
    for(var n=1;n<=numPages;n++) pageManagerSelection[n]=false;
    renderModalGrid();
  });

  exportSelectedPdfBtn.addEventListener('click', function(){
    var sel = getSelectedPageNumbers();
    if(!sel.length){ alert('선택된 페이지가 없습니다.'); return; }
    modalStatus.textContent = '내보내는 중...';
    buildAnnotatedPdfLibDoc().then(function(annotatedDoc){
      return PDFLib.PDFDocument.create().then(function(outDoc){
        var indices = sel.map(function(n){ return n-1; });
        return outDoc.copyPages(annotatedDoc, indices).then(function(copiedPages){
          copiedPages.forEach(function(p){ outDoc.addPage(p); });
          var factor = parseFloat(exportScaleSelect.value) || 1;
          if(factor===1) return outDoc.save();
          return scaleUpDocument(outDoc, factor).then(function(scaledDoc){ return scaledDoc.save(); });
        });
      });
    }).then(function(bytes){
      return saveFileWithPicker(bytes, fileNameBase + '_추출.pdf', 'application/pdf', 'pdf');
    }).then(function(){
      modalStatus.textContent = sel.length + '개 페이지 저장 완료';
    }).catch(function(err){
      console.error(err);
      modalStatus.textContent = '오류가 발생했습니다';
    });
  });

  exportSelectedJpgBtn.addEventListener('click', function(){
    var sel = getSelectedPageNumbers();
    if(!sel.length){ alert('선택된 페이지가 없습니다.'); return; }
    modalStatus.textContent = 'JPG로 변환 중...';
    var jpgScale = 2.5;
    var images = [];
    var chain = Promise.resolve();
    sel.forEach(function(pageNum){
      chain = chain.then(function(){
        return pdfDoc.getPage(pageNum).then(function(page){
          var totalRotation = (((page.rotate||0) + (pageRotations[pageNum]||0)) % 360 + 360) % 360;
          var vp = page.getViewport({scale: jpgScale, rotation: totalRotation});
          var canvas = document.createElement('canvas');
          canvas.width = vp.width; canvas.height = vp.height;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
          return page.render({canvasContext: ctx, viewport: vp}).promise.then(function(){
            var anns = annotations[pageNum] || [];
            if(anns.length && !pageRotations[pageNum]){
              var scaleRatio = jpgScale/editScale;
              ctx.save();
              ctx.scale(scaleRatio, scaleRatio);
              anns.forEach(function(a){ drawAnn(ctx, a, false); });
              ctx.restore();
            }
            images.push({ pageNum: pageNum, dataUrl: canvas.toDataURL('image/jpeg', 0.92) });
          });
        });
      });
    });
    chain.then(function(){
      if(images.length===1){
        return saveFileWithPicker(dataUrlToBytes(images[0].dataUrl), fileNameBase + '_p' + images[0].pageNum + '.jpg', 'image/jpeg', 'jpg').then(function(){
          modalStatus.textContent = '완료';
        });
      } else {
        var zip = new JSZip();
        images.forEach(function(img){
          zip.file(fileNameBase + '_p' + img.pageNum + '.jpg', dataUrlToBytes(img.dataUrl));
        });
        return zip.generateAsync({type:'blob'}).then(function(blob){
          return saveFileWithPicker(blob, fileNameBase + '_jpg.zip', 'application/zip', 'zip');
        }).then(function(){
          modalStatus.textContent = images.length + '개 이미지 zip으로 저장 완료';
        });
      }
    }).catch(function(err){
      console.error(err);
      modalStatus.textContent = '오류가 발생했습니다';
    });
  });

  function xmlEscape(s){
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
  }

  function extractPageBlocks(page){
    return page.getTextContent().then(function(textContent){
      var items = textContent.items.filter(function(it){ return it.str && it.str.trim().length>0; });
      var lines = [];
      items.forEach(function(it){
        var y = it.transform[5];
        var x = it.transform[4];
        var w = it.width || (it.str.length * (it.height||8) * 0.5);
        var line = null;
        for(var i=0;i<lines.length;i++){
          if(Math.abs(lines[i].y - y) < 4){ line = lines[i]; break; }
        }
        if(!line){ line = { y:y, items:[] }; lines.push(line); }
        line.items.push({ x:x, endX:x+w, str: it.str, fontSize: it.height || 10 });
      });
      lines.sort(function(a,b){ return b.y - a.y; });
      lines.forEach(function(l){ l.items.sort(function(a,b){ return a.x-b.x; }); });

      var rows = lines.map(function(l){
        var cells = [];
        var cur = '';
        var lastEndX = null;
        var avgFont = l.items.reduce(function(s,it){ return s+it.fontSize; },0)/Math.max(1,l.items.length);
        l.items.forEach(function(it){
          if(lastEndX!==null && (it.x - lastEndX) > Math.max(avgFont*1.4, 14)){
            cells.push(cur.trim());
            cur = '';
          }
          cur += (cur && !cur.endsWith(' ') ? ' ' : '') + it.str;
          lastEndX = it.endX;
        });
        if(cur.trim()) cells.push(cur.trim());
        return cells;
      });

      var blocks = [];
      var i = 0;
      while(i < rows.length){
        var cellCount = rows[i].length;
        if(cellCount>=2){
          var j = i;
          while(j<rows.length && rows[j].length===cellCount) j++;
          if(j-i>=3){
            blocks.push({ type:'table', rows: rows.slice(i,j) });
            i = j;
            continue;
          }
        }
        blocks.push({ type:'paragraph', text: rows[i].join('  ') });
        i++;
      }
      return blocks;
    }).then(function(blocks){
      return page.getOperatorList().then(function(opList){
        var images = [];
        var seen = {};
        for(var k=0;k<opList.fnArray.length;k++){
          if(opList.fnArray[k]===pdfjsLib.OPS.paintImageXObject){
            var name = opList.argsArray[k][0];
            if(seen[name]) continue;
            seen[name] = true;
            try{
              var imgObj = page.objs.get(name);
              if(imgObj && imgObj.width && imgObj.height){
                var dataUrl = imageObjToDataUrl(imgObj);
                if(dataUrl) images.push({ dataUrl: dataUrl, width: imgObj.width, height: imgObj.height });
              }
            } catch(err){ /* skip unreadable image */ }
          }
        }
        images.forEach(function(img){ blocks.push({ type:'image', dataUrl: img.dataUrl, width: img.width, height: img.height }); });
        return blocks;
      });
    });
  }

  function imageObjToDataUrl(imgObj){
    var w = imgObj.width, h = imgObj.height;
    var canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext('2d');
    var imgData = ctx.createImageData(w, h);
    var src = imgObj.data;
    if(!src) return null;
    var out = imgData.data;
    if(src.length === w*h*4){
      out.set(src);
    } else if(src.length === w*h*3){
      for(var i=0,j=0;i<src.length;i+=3,j+=4){ out[j]=src[i]; out[j+1]=src[i+1]; out[j+2]=src[i+2]; out[j+3]=255; }
    } else if(src.length === w*h){
      for(var i2=0,j2=0;i2<src.length;i2++,j2+=4){ out[j2]=src[i2]; out[j2+1]=src[i2]; out[j2+2]=src[i2]; out[j2+3]=255; }
    } else {
      return null;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function buildDocxBlob(pagesBlocks){
    var zip = new JSZip();
    var mediaFiles = [];
    var bodyXml = '';
    var relId = 1;
    var rels = [];

    pagesBlocks.forEach(function(pb, pageIdx){
      bodyXml += '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">' + xmlEscape(pb.pageNum + ' 페이지') + '</w:t></w:r></w:p>';
      pb.blocks.forEach(function(block){
        if(block.type==='paragraph'){
          bodyXml += '<w:p><w:r><w:t xml:space="preserve">' + xmlEscape(block.text) + '</w:t></w:r></w:p>';
        } else if(block.type==='table'){
          var colCount = block.rows[0].length;
          var tbl = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>';
          block.rows.forEach(function(row){
            tbl += '<w:tr>';
            for(var c=0;c<colCount;c++){
              var cellText = row[c]!==undefined ? row[c] : '';
              tbl += '<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr><w:p><w:r><w:t xml:space="preserve">' + xmlEscape(cellText) + '</w:t></w:r></w:p></w:tc>';
            }
            tbl += '</w:tr>';
          });
          tbl += '</w:tbl><w:p/>';
          bodyXml += tbl;
        } else if(block.type==='image'){
          var rId = 'rId' + (relId++);
          var mediaName = 'image' + mediaFiles.length + '.png';
          mediaFiles.push({ name: mediaName, dataUrl: block.dataUrl });
          rels.push({ id: rId, target: 'media/' + mediaName });
          var maxWEmu = 5486400;
          var aspect = block.height / block.width;
          var wEmu = Math.min(maxWEmu, block.width * 9525);
          var hEmu = Math.round(wEmu * aspect);
          bodyXml += '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
            '<wp:extent cx="' + wEmu + '" cy="' + hEmu + '"/>' +
            '<wp:docPr id="' + relId + '" name="' + mediaName + '"/>' +
            '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
            '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
            '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
            '<pic:nvPicPr><pic:cNvPr id="0" name="' + mediaName + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
            '<pic:blipFill><a:blip r:embed="' + rId + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
            '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + wEmu + '" cy="' + hEmu + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
            '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
        }
      });
      if(pageIdx < pagesBlocks.length-1){
        bodyXml += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      }
    });

    var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<w:body>' + bodyXml + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>';

    var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      rels.map(function(r){ return '<Relationship Id="' + r.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="' + r.target + '"/>'; }).join('') +
      '</Relationships>';

    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="png" ContentType="image/png"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '</Types>';

    var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';

    var stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>' +
      '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/>' +
      '<w:tblPr><w:tblBorders>' +
      '<w:top w:val="single" w:sz="4" w:color="auto"/><w:left w:val="single" w:sz="4" w:color="auto"/>' +
      '<w:bottom w:val="single" w:sz="4" w:color="auto"/><w:right w:val="single" w:sz="4" w:color="auto"/>' +
      '<w:insideH w:val="single" w:sz="4" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:color="auto"/>' +
      '</w:tblBorders></w:tblPr></w:style></w:styles>';

    zip.file('[Content_Types].xml', contentTypes);
    zip.file('_rels/.rels', rootRels);
    zip.file('word/document.xml', documentXml);
    zip.file('word/styles.xml', stylesXml);
    zip.file('word/_rels/document.xml.rels', docRels);
    mediaFiles.forEach(function(m){ zip.file('word/media/' + m.name, dataUrlToBytes(m.dataUrl)); });

    return zip.generateAsync({ type:'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  exportSelectedWordBtn.addEventListener('click', function(){
    var sel = getSelectedPageNumbers();
    if(!sel.length){ alert('선택된 페이지가 없습니다.'); return; }
    modalStatus.textContent = 'Word로 변환 중... (시간이 걸릴 수 있어요)';
    var chain = Promise.resolve();
    var pagesBlocks = [];
    sel.forEach(function(pageNum){
      chain = chain.then(function(){
        return pdfDoc.getPage(pageNum).then(function(page){
          return extractPageBlocks(page).then(function(blocks){
            pagesBlocks.push({ pageNum: pageNum, blocks: blocks });
          });
        });
      });
    });
    chain.then(function(){
      return buildDocxBlob(pagesBlocks);
    }).then(function(blob){
      return saveFileWithPicker(blob, fileNameBase + '_변환.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx');
    }).then(function(){
      modalStatus.textContent = 'Word 변환 완료 (텍스트/표/이미지는 최대한 자동 인식된 결과이며, 원본과 100% 동일한 레이아웃은 아닐 수 있어요)';
    }).catch(function(err){
      console.error(err);
      modalStatus.textContent = '변환 중 오류가 발생했습니다';
    });
  });

  deleteSelectedPagesBtn.addEventListener('click', function(){
    var toDelete = getSelectedPageNumbers();
    if(!toDelete.length){ alert('삭제할 페이지를 먼저 선택하세요.'); return; }
    if(toDelete.length>=numPages){ alert('모든 페이지를 삭제할 수는 없습니다. 최소 1페이지는 남아 있어야 해요.'); return; }
    var ok = confirm(toDelete.length + '개 페이지를 삭제합니다. 이 작업은 되돌릴 수 없습니다 (Ctrl+Z로도 복구되지 않아요). 계속할까요?');
    if(!ok) return;

    var deleteSet = {};
    toDelete.forEach(function(n){ deleteSet[n] = true; });
    var keptList = pageOrder.filter(function(n){ return !deleteSet[n]; });

    modalStatus.textContent = '페이지 삭제하는 중...';
    PDFLib.PDFDocument.load(pdfBytesOriginal).then(function(srcDoc){
      return PDFLib.PDFDocument.create().then(function(outDoc){
        var indices = keptList.map(function(n){ return n-1; });
        return outDoc.copyPages(srcDoc, indices).then(function(copied){
          copied.forEach(function(p){ outDoc.addPage(p); });
          return outDoc.save();
        });
      });
    }).then(function(newBytes){
      var newAnnotations = {};
      var newRotations = {};
      keptList.forEach(function(oldPageNum, idx){
        if(annotations[oldPageNum]) newAnnotations[idx+1] = annotations[oldPageNum];
        if(pageRotations[oldPageNum]) newRotations[idx+1] = pageRotations[oldPageNum];
      });
      annotations = newAnnotations;
      pageRotations = newRotations;
      pdfBytesOriginal = newBytes;
      return pdfOpen(newBytes.slice()).promise;
    }).then(function(doc){
      pdfDoc = doc;
      numPages = doc.numPages;
      pageOrder = [];
      for(var n=1;n<=numPages;n++) pageOrder.push(n);
      pageManagerSelection = {};
      selectedId = null; selectedGroupIds = [];
      undoStack = []; redoStack = [];
      updateUndoRedoBtns(); updateDeleteBtn();
      currentPage = Math.min(currentPage, numPages);
      renderModalGrid();
      renderPage(currentPage);
      modalStatus.textContent = toDelete.length + '개 페이지 삭제 완료 (총 ' + numPages + '페이지 남음)';
    }).catch(function(err){
      console.error(err);
      modalStatus.textContent = '삭제 중 오류가 발생했습니다';
    });
  });

  appendFileInput.addEventListener('change', function(e){
    handleIncomingFiles(e.target.files);
    appendFileInput.value = '';
  });

})();
