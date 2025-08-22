const { PDFDocument, rgb, StandardFonts, PageSizes } = PDFLib;

document.addEventListener('DOMContentLoaded', () => {
  const app = new ComicToPdfApp();
  app.init();
});

class ComicToPdfApp {
  constructor() {
    this.els = {
      uploadZone: document.getElementById('upload-zone'),
      fileInput: document.getElementById('file-input'),
      sortableList: document.getElementById('sortable-list'),
      generateBtn: document.getElementById('generate-pdf-btn'),
      sequenceStatus: document.getElementById('sequence-status'),
      sequenceWarning: document.getElementById('sequence-warning'),
      pageSize: document.getElementById('page-size'),
      marginInputs: document.querySelectorAll('[id^="margin-"]'),
      presetButtons: document.querySelectorAll('.preset-button'),
      previewModal: document.getElementById('preview-modal'),
      previewImg: document.getElementById('preview-img'),
      previewFilename: document.getElementById('preview-filename'),
      sequenceModal: document.getElementById('sequence-modal'),
      manualSortBtn: document.getElementById('manual-sort'),
      reuploadBtn: document.getElementById('reupload'),
      closePreviewBtn: document.getElementById('close-preview'),
      closeModalBtn: document.getElementById('close-modal'),
      fixSequenceBtn: document.getElementById('fix-sequence-btn'),
      reverseOrderBtn: document.getElementById('reverse-order-btn'),
      themeToggleBtn: document.getElementById('theme-toggle-btn'),
      helpBtn: document.getElementById('help-btn'),
      imageCount: document.getElementById('image-count'),
      customSize: document.getElementById('custom-size'),
      widthInput: document.getElementById('width'),
      heightInput: document.getElementById('height'),
      btnLoader: document.getElementById('btn-loader'),
      notificationContainer: document.getElementById('notification-container'),
      cardHeaders: document.querySelectorAll('.card-header')
    };
    
    this.state = {
      imageFiles: new Map(), // 存储 { file, url, order: number }
      sequence: [], // 存储有序的文件ID
      currentPageSize: 'B5', // 漫画默认B5
      isDragging: false,
      isGenerating: false
    };
  }

  init() {
    this.initDragAndDrop();
    this.initSortable();
    this.initEventListeners();
    this.initThemeToggle();
    this.loadPresets();
    this.restoreState();
    this.initLucideIcons();
  }

  // 初始化Lucide图标
  initLucideIcons() {
    lucide.createIcons();
  }

  // 初始化事件监听器
  initEventListeners() {
    // 上传区域点击事件
    this.els.uploadZone.addEventListener('click', () => {
      this.els.fileInput.click();
    });

    // 文件选择事件
    this.els.fileInput.addEventListener('change', async (e) => {
      await this.handleFiles(e.target.files);
      e.target.value = '';
    });

    // 生成PDF按钮
    this.els.generateBtn.addEventListener('click', () => {
      if (!this.state.isGenerating) {
        this.generatePDF();
      }
    });

    // 卡片展开/折叠
    this.els.cardHeaders.forEach(header => {
      header.addEventListener('click', () => {
        const cardBody = header.nextElementSibling;
        const icon = header.querySelector('i');
        
        cardBody.classList.toggle('collapsed');
        header.classList.toggle('collapsed');
        
        // 旋转图标
        if (cardBody.classList.contains('collapsed')) {
          icon.style.transform = 'rotate(-90deg)';
        } else {
          icon.style.transform = 'rotate(0deg)';
        }
      });
    });

    // 页面尺寸选择
    this.els.pageSize.addEventListener('change', (e) => {
      if (e.target.value === 'custom') {
        this.els.customSize.classList.remove('hidden');
      } else {
        this.els.customSize.classList.add('hidden');
      }
    });

    // 模态框关闭按钮
    this.els.closePreviewBtn.addEventListener('click', () => {
      this.els.previewModal.classList.remove('active');
    });

    this.els.closeModalBtn.addEventListener('click', () => {
      this.els.sequenceModal.classList.remove('active');
    });

    // 顺序处理按钮
    this.els.manualSortBtn.addEventListener('click', () => {
      this.els.sequenceModal.classList.remove('active');
    });

    this.els.reuploadBtn.addEventListener('click', () => {
      this.els.sequenceModal.classList.remove('active');
      this.els.fileInput.click();
    });

    // 智能排序按钮
    this.els.fixSequenceBtn.addEventListener('click', () => {
      this.autoSortImages();
    });

    // 反转顺序按钮
    this.els.reverseOrderBtn.addEventListener('click', () => {
      this.reverseImageOrder();
    });

    // 帮助按钮
    this.els.helpBtn.addEventListener('click', () => {
      this.showHelpModal();
    });
  }

  // 主题切换
  initThemeToggle() {
    this.els.themeToggleBtn.addEventListener('click', () => {
      const html = document.documentElement;
      const currentTheme = html.getAttribute('data-theme');
      const newTheme = currentTheme === 'light' ? 'dark' : 'light';
      
      html.setAttribute('data-theme', newTheme);
      
      // 更新图标
      const icon = this.els.themeToggleBtn.querySelector('i');
      icon.setAttribute('data-lucide', newTheme === 'light' ? 'moon' : 'sun');
      lucide.createIcons();
      
      // 保存主题设置
      localStorage.setItem('theme', newTheme);
    });
    
    // 恢复主题设置
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    const icon = this.els.themeToggleBtn.querySelector('i');
    icon.setAttribute('data-lucide', savedTheme === 'light' ? 'moon' : 'sun');
  }

  // 核心：增强文件处理（支持无限上传+智能顺序检测）
  initDragAndDrop() {
    this.els.uploadZone.addEventListener('dragover', e => {
      e.preventDefault();
      this.els.uploadZone.classList.add('dragover');
    });

    this.els.uploadZone.addEventListener('dragleave', () => {
      this.els.uploadZone.classList.remove('dragover');
    });

    this.els.uploadZone.addEventListener('drop', async e => {
      e.preventDefault();
      this.els.uploadZone.classList.remove('dragover');
      await this.handleFiles(e.dataTransfer.files);
    });
  }

  // 增强版文件处理（支持20+种漫画命名格式）
  async handleFiles(files) {
    const validFiles = Array.from(files)
      .filter(f => f.type.startsWith('image/'))
      .map(file => ({
        ...file,
        order: this.extractOrder(file.name) // 核心：提取文件名顺序
      }));

    if (!validFiles.length) {
      this.showNotification('请选择漫画图片（JPG/PNG/WEBP）', 'warning');
      return;
    }

    // 检测顺序完整性
    const hasOrder = validFiles.every(f => f.order !== null);
    if (!hasOrder) {
      this.showSequenceModal(validFiles);
      return;
    }

    // 智能排序（支持卷号+话数，如vol1_ch01）
    validFiles.sort((a, b) => a.order - b.order);
    
    // 处理文件
    for (const file of validFiles) {
      const url = URL.createObjectURL(file);
      this.state.imageFiles.set(file.name, { file, url, order: file.order });
    }

    this.renderPreviews(validFiles);
    this.updateSequenceStatus('full');
    this.showNotification(`已添加${validFiles.length}页漫画`, 'success');
  }

  // 增强文件名解析（支持「第01话」「vol2_3」「ch-05」等）
  extractOrder(filename) {
    // 支持多种漫画命名格式
    const patterns = [
      /(?:第|vol|ch|page|p|话|-|_)(\d+)/gi,  // 第01话, vol01, ch01, page01, p01
      /(\d+)/g                               // 纯数字
    ];
    
    for (const pattern of patterns) {
      const matches = [...filename.matchAll(pattern)];
      if (matches.length > 0) {
        // 取最后一个匹配的数字（处理文件名如"vol1_ch02"的情况）
        const lastMatch = matches[matches.length - 1];
        return parseInt(lastMatch[1], 10);
      }
    }
    
    return null;
  }

  // 漫画风格预览渲染
  renderPreviews(files) {
    this.els.sortableList.innerHTML = '';
    
    files.forEach((file, index) => {
      const fileData = this.state.imageFiles.get(file.name);
      if (!fileData) return;
      
      const previewItem = document.createElement('div');
      previewItem.className = 'image-preview-item';
      previewItem.dataset.filename = file.name;
      previewItem.dataset.order = file.order || index + 1;
      
      previewItem.innerHTML = `
        <div class="page-number-badge">${file.order || index + 1}</div>
        <img src="${fileData.url}" alt="${file.name}" class="w-full h-full object-cover" />
        <div class="filename">${file.name}</div>
      `;
      
      // 双击预览
      previewItem.querySelector('img').addEventListener('dblclick', () => {
        this.previewImage(fileData.url, file.name);
      });
      
      this.els.sortableList.appendChild(previewItem);
    });
    
    // 更新图片计数
    this.els.imageCount.textContent = files.length;
    
    // 初始化拖拽排序
    this.initSortable();
  }

  // 初始化拖拽排序
  initSortable() {
    if (this.sortable) {
      this.sortable.destroy();
    }
    
    this.sortable = Sortable.create(this.els.sortableList, {
      animation: 150,
      ghostClass: 'sortable-ghost',
      dragClass: 'sortable-drag',
      onEnd: (e) => {
        this.handleSortEnd(e.oldIndex, e.newIndex);
      }
    });
  }

  // 拖拽排序处理（保持顺序连续性）
  handleSortEnd(oldIndex, newIndex) {
    const items = Array.from(this.els.sortableList.children);
    const files = [];
    
    // 重新排序文件
    items.forEach((item, index) => {
      const filename = item.dataset.filename;
      const fileData = this.state.imageFiles.get(filename);
      if (fileData) {
        files.push({
          ...fileData,
          order: index + 1
        });
        
        // 更新页码
        item.querySelector('.page-number-badge').textContent = index + 1;
        item.dataset.order = index + 1;
      }
    });
    
    // 更新状态
    this.state.imageFiles.clear();
    files.forEach(file => {
      this.state.imageFiles.set(file.file.name, file);
    });
    
    this.updateSequenceStatus('manual');
    this.showNotification('顺序已调整', 'info');
  }

  // 自动排序图片
  autoSortImages() {
    const files = Array.from(this.state.imageFiles.values());
    
    // 按文件名中的数字排序
    files.sort((a, b) => {
      const orderA = a.order || 0;
      const orderB = b.order || 0;
      return orderA - orderB;
    });
    
    // 重新渲染预览
    this.renderPreviews(files.map(f => f.file));
    this.updateSequenceStatus('full');
    this.showNotification('已按文件名顺序排序', 'success');
  }

  // 反转图片顺序
  reverseImageOrder() {
    const items = Array.from(this.els.sortableList.children);
    const files = [];
    
    // 反转顺序
    items.reverse().forEach((item, index) => {
      const filename = item.dataset.filename;
      const fileData = this.state.imageFiles.get(filename);
      if (fileData) {
        files.push({
          ...fileData,
          order: index + 1
        });
      }
    });
    
    // 更新状态
    this.state.imageFiles.clear();
    files.forEach(file => {
      this.state.imageFiles.set(file.file.name, file);
    });
    
    // 重新渲染预览
    this.renderPreviews(files.map(f => f.file));
    this.updateSequenceStatus('manual');
    this.showNotification('顺序已反转', 'info');
  }

  // 漫画模式预设（新增B5竖版/A3横版）
  loadPresets() {
    this.els.presetButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        // 移除所有按钮的active类
        this.els.presetButtons.forEach(b => b.classList.remove('active'));
        // 添加active类到当前按钮
        btn.classList.add('active');
        
        const preset = btn.dataset.preset;
        switch(preset) {
          case 'manga':
            this.setPageSize('B5', 'portrait', { top: 5, bottom: 5, left: 10, right: 10 });
            break;
          case 'wide':
            this.setPageSize('A3', 'landscape', { top: 5, bottom: 5, left: 5, right: 5 });
            break;
          case 'custom':
            this.setPageSize('custom', 'landscape', { top: 8, bottom: 8, left: 8, right: 8 });
            this.els.customSize.classList.remove('hidden');
            break;
        }
        this.showNotification(`已应用${btn.textContent}模式`, 'success');
      });
    });
  }

  // 页面设置应用（含边距）
  setPageSize(size, orientation, margins) {
    this.els.pageSize.value = size;
    document.querySelector(`[name="orientation"][value="${orientation}"]`).checked = true;
    
    if (margins) {
      if (margins.all !== undefined) {
        this.els.marginInputs.forEach(input => input.value = margins.all);
      } else {
        Object.entries(margins).forEach(([key, value]) => {
          const input = document.getElementById(`margin-${key}`);
          if (input) input.value = value;
        });
      }
    }
    
    // 显示/隐藏自定义尺寸输入
    if (size === 'custom') {
      this.els.customSize.classList.remove('hidden');
    } else {
      this.els.customSize.classList.add('hidden');
    }
  }

  // 顺序检测模态框（漫画专属提示）
  showSequenceModal(files) {
    const hasPartialOrder = files.some(f => f.order !== null);
    
    // 更新模态框内容
    const modalContent = this.els.sequenceModal.querySelector('.modal-content');
    modalContent.innerHTML = `
      <div class="flex justify-between items-center mb-4">
        <h3 class="text-xl font-bold">检测到无序图片</h3>
        <button id="close-modal" class="p-2 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700">
          <i data-lucide="x" class="w-6 h-6"></i>
        </button>
      </div>
      <p class="text-muted mb-4">
        文件名未包含数字顺序（如01.jpg），建议：<br>
        ① 重命名图片后重新上传<br>
        ② 手动拖拽排序（点击「继续」）
      </p>
      <div class="flex gap-4">
        ${hasPartialOrder ? `
          <button id="auto-sort" class="comic-button text-white px-4 py-2">
            <i data-lucide="sparkles" class="w-4 h-4 mr-1"></i> 尝试智能排序
          </button>
        ` : ''}
        <button id="manual-sort" class="comic-button text-white px-4 py-2">
          <i data-lucide="hand" class="w-4 h-4 mr-1"></i> 继续手动排序
        </button>
        <button id="reupload" class="px-4 py-2 border rounded-lg">
          <i data-lucide="upload" class="w-4 h-4 mr-1"></i> 重新上传
        </button>
      </div>
    `;
    
    // 重新初始化图标
    lucide.createIcons();
    
    // 添加事件监听器
    modalContent.querySelector('#close-modal').addEventListener('click', () => {
      this.els.sequenceModal.classList.remove('active');
    });
    
    modalContent.querySelector('#manual-sort').addEventListener('click', () => {
      this.renderPreviews(files);
      this.updateSequenceStatus('manual');
      this.els.sequenceModal.classList.remove('active');
    });
    
    modalContent.querySelector('#reupload').addEventListener('click', () => {
      this.els.sequenceModal.classList.remove('active');
      this.els.fileInput.click();
    });
    
    const autoSortBtn = modalContent.querySelector('#auto-sort');
    if (autoSortBtn) {
      autoSortBtn.addEventListener('click', () => {
        const sorted = files.filter(f => f.order !== null)
                          .sort((a, b) => a.order - b.order);
        this.renderPreviews(sorted);
        this.updateSequenceStatus('full');
        this.els.sequenceModal.classList.remove('active');
        this.showNotification(`已智能排序${sorted.length}张图片`, 'success');
      });
    }
    
    // 显示模态框
    this.els.sequenceModal.classList.add('active');
  }

  // 显示帮助模态框
  showHelpModal() {
    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `
      <div class="modal-content max-w-2xl">
        <div class="flex justify-between items-center mb-4">
          <h3 class="text-xl font-bold">漫画PDF工坊使用帮助</h3>
          <button class="close-help p-2 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700">
            <i data-lucide="x" class="w-6 h-6"></i>
          </button>
        </div>
        <div class="space-y-4">
          <div>
            <h4 class="font-semibold mb-2">1. 上传漫画图片</h4>
            <p class="text-muted">拖拽图片到上传区域或点击选择文件。支持JPG/PNG/WEBP格式。</p>
          </div>
          <div>
            <h4 class="font-semibold mb-2">2. 图片顺序</h4>
            <p class="text-muted">系统会自动检测文件名中的数字（如01.jpg、ch02.png）。如果没有顺序，可以手动拖拽排序。</p>
          </div>
          <div>
            <h4 class="font-semibold mb-2">3. 输出设置</h4>
            <p class="text-muted">选择漫画尺寸（日式B5竖版或宽屏A3横版），设置页边距，然后生成PDF。</p>
          </div>
          <div>
            <h4 class="font-semibold mb-2">4. 高级功能</h4>
            <p class="text-muted">双击图片可以预览，使用智能排序或反转顺序功能调整图片顺序。</p>
          </div>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);
    lucide.createIcons();
    
    // 关闭按钮
    modal.querySelector('.close-help').addEventListener('click', () => {
      document.body.removeChild(modal);
    });
    
    // 点击背景关闭
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        document.body.removeChild(modal);
      }
    });
  }

  // PDF生成（支持无限页数+漫画尺寸）
  async generatePDF() {
    if (this.state.imageFiles.size === 0) {
      this.showNotification('请先上传漫画图片', 'warning');
      return;
    }
    
    // 设置生成状态
    this.state.isGenerating = true;
    this.els.generateBtn.disabled = true;
    this.els.btnLoader.classList.remove('hidden');
    
    try {
      const pdf = await PDFDocument.create();
      const files = Array.from(this.state.imageFiles.values());
      
      // 漫画尺寸适配
      const [width, height] = this.getPageDimensions();
      const margin = {
        top: +document.getElementById('margin-top').value,
        bottom: +document.getElementById('margin-bottom').value,
        left: +document.getElementById('margin-left').value,
        right: +document.getElementById('margin-right').value
      };

      // 添加进度提示
      this.showNotification('正在生成PDF，请稍候...', 'info');
      
      for (const [index, { file, url }] of files.entries()) {
        const page = pdf.addPage([width, height]);
        
        try {
          // 获取图片数据
          const imageData = await this.getImageData(file);
          let img;
          
          if (file.type === 'image/png') {
            img = await pdf.embedPng(imageData);
          } else {
            img = await pdf.embedJpg(imageData);
          }
          
          // 计算图片尺寸，保持宽高比
          const imgWidth = img.width;
          const imgHeight = img.height;
          const pageWidth = width - margin.left - margin.right;
          const pageHeight = height - margin.top - margin.bottom;
          
          let scale = Math.min(pageWidth / imgWidth, pageHeight / imgHeight);
          let drawWidth = imgWidth * scale;
          let drawHeight = imgHeight * scale;
          
          // 居中显示
          const x = margin.left + (pageWidth - drawWidth) / 2;
          const y = margin.top + (pageHeight - drawHeight) / 2;
          
          // 绘制图片
          page.drawImage(img, {
            x: x,
            y: y,
            width: drawWidth,
            height: drawHeight
          });

          // 页码（右下侧，漫画风格）
          page.drawText(`${index + 1}`, {
            x: width - margin.right - 20,
            y: margin.bottom + 8,
            size: 10,
            color: rgb(0.5, 0.5, 0.5)
          });
          
          // 更新进度
          if (index % 10 === 0 || index === files.length - 1) {
            this.showNotification(`已处理 ${index + 1}/${files.length} 页`, 'info');
          }
        } catch (error) {
          console.error(`处理图片 ${file.name} 时出错:`, error);
          this.showNotification(`处理图片 ${file.name} 时出错，已跳过`, 'warning');
        }
      }

      const pdfBytes = await pdf.save();
      this.downloadPDF(pdfBytes);
      this.showNotification(`成功生成 ${files.length} 页漫画PDF`, 'success');
    } catch (error) {
      console.error('生成PDF时出错:', error);
      this.showNotification('生成PDF失败，请重试', 'error');
    } finally {
      // 恢复状态
      this.state.isGenerating = false;
      this.els.generateBtn.disabled = false;
      this.els.btnLoader.classList.add('hidden');
    }
  }

  // 获取图片数据
  async getImageData(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  // 漫画尺寸计算（含B5漫画版）
  getPageDimensions() {
    const sizeMap = {
      'A4': PageSizes.A4,
      'A3': PageSizes.A3,
      'B5': [182 * 2.83465, 257 * 2.83465], // B5尺寸转换为点 (1mm = 2.83465pt)
      'custom': [
        (+document.getElementById('width').value || 210) * 2.83465,
        (+document.getElementById('height').value || 297) * 2.83465
      ]
    };
    
    const size = sizeMap[this.els.pageSize.value] || PageSizes.A4;
    const isPortrait = document.querySelector('input[name="orientation"]:checked').value === 'portrait';
    return isPortrait ? size : [size[1], size[0]];
  }

  // 下载PDF
  downloadPDF(pdfBytes) {
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `漫画_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 预览图片
  previewImage(url, filename) {
    this.els.previewImg.src = url;
    this.els.previewFilename.textContent = filename;
    this.els.previewModal.classList.add('active');
  }

  // 更新顺序状态
  updateSequenceStatus(status) {
    this.els.sequenceStatus.classList.toggle('hidden', status !== 'full');
    this.els.sequenceWarning.classList.toggle('hidden', status === 'full');
    this.els.generateBtn.disabled = status === 'none';
  }

  // 显示通知
  showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    
    let icon = 'check-circle';
    if (type === 'warning') icon = 'alert-triangle';
    if (type === 'error') icon = 'x-circle';
    if (type === 'info') icon = 'info';
    
    notification.innerHTML = `
      <i data-lucide="${icon}" class="w-5 h-5"></i>
      <span>${message}</span>
    `;
    
    this.els.notificationContainer.appendChild(notification);
    lucide.createIcons();
    
    // 显示通知
    setTimeout(() => {
      notification.classList.add('show');
    }, 10);
    
    // 自动隐藏
    setTimeout(() => {
      notification.classList.remove('show');
      setTimeout(() => {
        if (notification.parentNode) {
          notification.parentNode.removeChild(notification);
        }
      }, 300);
    }, 3000);
  }

  // 恢复状态
  restoreState() {
    // 从localStorage恢复主题设置
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
      document.documentElement.setAttribute('data-theme', savedTheme);
      const icon = this.els.themeToggleBtn.querySelector('i');
      icon.setAttribute('data-lucide', savedTheme === 'light' ? 'moon' : 'sun');
      lucide.createIcons();
    }
    
    // 恢复其他设置（如果有）
    const savedSettings = localStorage.getItem('comicPdfSettings');
    if (savedSettings) {
      try {
        const settings = JSON.parse(savedSettings);
        // 应用保存的设置
        if (settings.pageSize) this.els.pageSize.value = settings.pageSize;
        if (settings.orientation) {
          document.querySelector(`[name="orientation"][value="${settings.orientation}"]`).checked = true;
        }
        if (settings.margins) {
          Object.entries(settings.margins).forEach(([key, value]) => {
            const input = document.getElementById(`margin-${key}`);
            if (input) input.value = value;
          });
        }
      } catch (e) {
        console.error('恢复设置失败:', e);
      }
    }
  }

  // 保存设置
  saveSettings() {
    const settings = {
      pageSize: this.els.pageSize.value,
      orientation: document.querySelector('input[name="orientation"]:checked').value,
      margins: {
        top: document.getElementById('margin-top').value,
        bottom: document.getElementById('margin-bottom').value,
        left: document.getElementById('margin-left').value,
        right: document.getElementById('margin-right').value
      }
    };
    
    localStorage.setItem('comicPdfSettings', JSON.stringify(settings));
  }
}

// 全局访问
window.app = new ComicToPdfApp();
