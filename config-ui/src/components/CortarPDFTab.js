import React, { useEffect, useMemo, useRef, useState } from 'react';

const DEFAULT_CUT_CONFIG = {
    cutTop: 25,
    cutBottom: 140,
    cutLeft: 0,
    cutRight: 150,
    pageWidth: 969.61,
    pageHeight: 841.89,
    labels: [
        { x: 25, y: 0, w: 264.16, h: 676.89 },
        { x: 289.16, y: 0, w: 266.29, h: 676.89 },
        { x: 555.45, y: 0, w: 264.16, h: 676.89 },
    ],
};

const A4_2X2_CUT_CONFIG = {
    cutTop: 0,
    cutBottom: 0,
    cutLeft: 0,
    cutRight: 0,
    pageWidth: 595.28,
    pageHeight: 841.89,
    labels: [
        { x: 0, y: 0, w: 297.64, h: 420.95 },
        { x: 297.64, y: 0, w: 297.64, h: 420.95 },
        { x: 0, y: 420.95, w: 297.64, h: 420.94 },
        { x: 297.64, y: 420.95, w: 297.64, h: 420.94 },
    ],
};

const toNumber = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

// Conversão de unidades (base interna: pontos PDF)
const UNIT_TO_PT = { pt: 1, mm: 72 / 25.4, cm: 72 / 2.54, in: 72 };
const toUnit = (ptVal, u) => ptVal / UNIT_TO_PT[u];
const fromUnit = (val, u) => val * UNIT_TO_PT[u];
const UNIT_STEP = { pt: '0.01', mm: '0.1', cm: '0.01', in: '0.001' };
const UNIT_LABEL = { pt: 'pt', mm: 'mm', cm: 'cm', in: 'pol' };
const UNIT_DECIMALS = { pt: 2, mm: 1, cm: 2, in: 3 };
const fmt = (ptVal, u) => parseFloat(toUnit(ptVal, u).toFixed(UNIT_DECIMALS[u]));
const normalizeModelName = (name) => name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const NumericInput = ({ value, unit, onChange, min, disabled, className }) => {
    const formattedValue = String(fmt(toNumber(value), unit));
    const [inputValue, setInputValue] = useState(formattedValue);
    const [isEditing, setIsEditing] = useState(false);

    useEffect(() => {
        if (!isEditing) {
            setInputValue(formattedValue);
        }
    }, [formattedValue, isEditing]);

    const handleChange = (event) => {
        const nextValue = event.target.value;
        setInputValue(nextValue);

        if (nextValue !== '' && Number.isFinite(Number(nextValue))) {
            onChange(fromUnit(Number(nextValue), unit));
        }
    };

    const handleBlur = () => {
        setIsEditing(false);
        setInputValue(formattedValue);
    };

    return (
        <input
            type="number"
            min={min}
            step={UNIT_STEP[unit]}
            value={inputValue}
            onFocus={() => setIsEditing(true)}
            onChange={handleChange}
            onBlur={handleBlur}
            disabled={disabled}
            className={className}
        />
    );
};

// Tamanhos de papel padrão em pontos PDF (pt)
const PAPER_SIZES = [
    { label: 'A3',           w: 841.89,  h: 1190.55 },
    { label: 'A4',           w: 595.28,  h: 841.89  },
    { label: 'A5',           w: 419.53,  h: 595.28  },
    { label: 'Carta (Letter)',w: 612,     h: 792     },
    { label: 'Ofício (Legal)',w: 612,     h: 1008    },
    { label: '10×15 cm',     w: 283.46,  h: 425.20  },
    { label: '15×20 cm',     w: 425.20,  h: 566.93  },
];

const CUT_CONFIG_STORAGE_KEY = 'pdfCommander.cortarPdf.cutConfig';

const isValidCutConfig = (config) => {
    const numericFields = ['cutTop', 'cutBottom', 'cutLeft', 'cutRight', 'pageWidth', 'pageHeight'];
    return config
        && typeof config === 'object'
        && numericFields.every(field => Number.isFinite(Number(config[field])))
        && Number(config.pageWidth) > 0
        && Number(config.pageHeight) > 0
        && Array.isArray(config.labels)
        && config.labels.length > 0
        && config.labels.every(label => (
            ['x', 'y', 'w', 'h'].every(field => Number.isFinite(Number(label[field])))
            && Number(label.w) > 0
            && Number(label.h) > 0
        ));
};

const loadSavedCutConfig = () => {
    try {
        const savedConfig = localStorage.getItem(CUT_CONFIG_STORAGE_KEY);
        return savedConfig ? JSON.parse(savedConfig) : DEFAULT_CUT_CONFIG;
    } catch (error) {
        console.warn('Não foi possível carregar o modelo de corte salvo:', error);
        return DEFAULT_CUT_CONFIG;
    }
};

const CortarPDFTab = ({ isDarkMode }) => {
    const fileInputRef = useRef(null);
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [outputDir, setOutputDir] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);
    const [processingStatus, setProcessingStatus] = useState('');
    const [unirEtiquetas, setUnirEtiquetas] = useState(false);
    const [processingLogs, setProcessingLogs] = useState([]);
    const [processMode, setProcessMode] = useState('single'); // 'single' ou 'all'
    const [currentProcessingFile, setCurrentProcessingFile] = useState(null);
    const [showErrorConfirm, setShowErrorConfirm] = useState(false);
    const [errorFileName, setErrorFileName] = useState('');
    const [pendingFilesQueue, setPendingFilesQueue] = useState([]); // eslint-disable-line no-unused-vars
    const [cutConfig, setCutConfig] = useState(loadSavedCutConfig);
    const [loadedModelName, setLoadedModelName] = useState('');
    const [showSaveModelModal, setShowSaveModelModal] = useState(false);
    const [showModelsModal, setShowModelsModal] = useState(false);
    const [modelName, setModelName] = useState('');
    const [savedModels, setSavedModels] = useState([]);
    const [isLoadingModels, setIsLoadingModels] = useState(false);
    const [showProgressModal, setShowProgressModal] = useState(false);
    const [unit, setUnit] = useState('mm');
    const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');
    const [pdfInfo, setPdfInfo] = useState(null);
    const firstPreviewFile = selectedFiles[0]?.file || null;

    const preview = useMemo(() => {
        const pageWidth = toNumber(cutConfig.pageWidth, DEFAULT_CUT_CONFIG.pageWidth);
        const pageHeight = toNumber(cutConfig.pageHeight, DEFAULT_CUT_CONFIG.pageHeight);
        const cutTop = toNumber(cutConfig.cutTop, DEFAULT_CUT_CONFIG.cutTop);
        const cutBottom = toNumber(cutConfig.cutBottom, DEFAULT_CUT_CONFIG.cutBottom);
        const cutLeft = toNumber(cutConfig.cutLeft, DEFAULT_CUT_CONFIG.cutLeft);
        const cutRight = toNumber(cutConfig.cutRight, DEFAULT_CUT_CONFIG.cutRight);
        const usableWidth = Math.max(0, pageWidth - cutLeft - cutRight);
        const usableHeight = Math.max(0, pageHeight - cutTop - cutBottom);

        return {
            pageWidth,
            pageHeight,
            cutTop,
            cutBottom,
            cutLeft,
            cutRight,
            usableWidth,
            usableHeight,
            isValid: usableWidth > 0 && usableHeight > 0 && cutConfig.labels.every(label => {
                const x = toNumber(label.x);
                const y = toNumber(label.y);
                const w = toNumber(label.w);
                const h = toNumber(label.h, usableHeight);
                return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= usableWidth && y + h <= usableHeight;
            }),
        };
    }, [cutConfig]);

    const updateCutConfig = (field, value) => {
        setCutConfig(prev => ({ ...prev, [field]: value }));
    };

    const updateLabelConfig = (index, field, value) => {
        setCutConfig(prev => ({
            ...prev,
            labels: prev.labels.map((label, labelIndex) => (
                labelIndex === index ? { ...label, [field]: value } : label
            )),
        }));
    };

    const resetCutConfig = () => {
        setCutConfig(DEFAULT_CUT_CONFIG);
    };

    const saveCutConfigModel = async () => {
        const ipcRenderer = getIpcRenderer();
        if (!ipcRenderer) {
            alert('Esta opção está disponível somente no aplicativo.');
            return;
        }

        try {
            const result = await ipcRenderer.invoke('save-cut-model', {
                name: modelName,
                model: {
                    type: 'pdf-commander-cut-model',
                    version: 1,
                    name: modelName.trim(),
                    config: getProcessingCutConfig(),
                },
            });

            if (result.success) {
                localStorage.setItem(CUT_CONFIG_STORAGE_KEY, JSON.stringify(cutConfig));
                setLoadedModelName(result.fileName);
                setModelName('');
                setShowSaveModelModal(false);
                addProcessingLog(`Modelo salvo: ${result.fileName}`);
            } else {
                throw new Error(result.error || 'Não foi possível salvar o arquivo.');
            }
        } catch (error) {
            alert('Não foi possível salvar o modelo: ' + error.message);
        }
    };

    const openModelsModal = async () => {
        const ipcRenderer = getIpcRenderer();
        if (!ipcRenderer) {
            alert('Esta opção está disponível somente no aplicativo.');
            return;
        }

        setShowModelsModal(true);
        setIsLoadingModels(true);
        try {
            const result = await ipcRenderer.invoke('list-cut-models');
            if (!result.success) {
                throw new Error(result.error || 'Não foi possível listar os modelos.');
            }
            setSavedModels(result.models);
        } catch (error) {
            setShowModelsModal(false);
            alert('Não foi possível carregar os modelos: ' + error.message);
        } finally {
            setIsLoadingModels(false);
        }
    };

    const loadCutConfigModel = async (fileName) => {
        const ipcRenderer = getIpcRenderer();
        try {
            const result = await ipcRenderer.invoke('load-cut-model', fileName);
            if (!result.success) {
                throw new Error(result.error || 'Não foi possível abrir o modelo.');
            }
            const config = result.model?.config || result.model;
            if (!isValidCutConfig(config)) {
                throw new Error('O modelo selecionado é inválido.');
            }

            setCutConfig(config);
            localStorage.setItem(CUT_CONFIG_STORAGE_KEY, JSON.stringify(config));
            setLoadedModelName(result.fileName);
            setShowModelsModal(false);
            addProcessingLog(`Modelo carregado: ${result.fileName}`);
        } catch (error) {
            alert('Não foi possível carregar o modelo: ' + error.message);
        }
    };

    const applyA4Preset = () => {
        const pageWidth = preview.pageWidth || A4_2X2_CUT_CONFIG.pageWidth;
        const pageHeight = preview.pageHeight || A4_2X2_CUT_CONFIG.pageHeight;
        const halfWidth = Number((pageWidth / 2).toFixed(2));
        const halfHeight = Number((pageHeight / 2).toFixed(2));

        setCutConfig({
            cutTop: 0,
            cutBottom: 0,
            cutLeft: 0,
            cutRight: 0,
            pageWidth,
            pageHeight,
            labels: [
                { x: 0, y: 0, w: halfWidth, h: halfHeight },
                { x: halfWidth, y: 0, w: Number((pageWidth - halfWidth).toFixed(2)), h: halfHeight },
                { x: 0, y: halfHeight, w: halfWidth, h: Number((pageHeight - halfHeight).toFixed(2)) },
                { x: halfWidth, y: halfHeight, w: Number((pageWidth - halfWidth).toFixed(2)), h: Number((pageHeight - halfHeight).toFixed(2)) },
            ],
        });
    };

    const getProcessingCutConfig = () => ({
        pageWidth: preview.pageWidth,
        pageHeight: preview.pageHeight,
        cutTop: preview.cutTop,
        cutBottom: preview.cutBottom,
        cutLeft: preview.cutLeft,
        cutRight: preview.cutRight,
        labels: cutConfig.labels.map(label => ({
            x: toNumber(label.x),
            y: toNumber(label.y),
            w: toNumber(label.w),
            h: toNumber(label.h, preview.usableHeight),
        })),
    });

    useEffect(() => {
        if (!firstPreviewFile) {
            setPdfPreviewUrl('');
            setPdfInfo(null);
            return undefined;
        }

        const firstFile = firstPreviewFile;
        const objectUrl = URL.createObjectURL(firstFile);
        setPdfPreviewUrl(objectUrl);

        let isActive = true;
        const loadPdfInfo = async () => {
            const ipcRenderer = getIpcRenderer();
            if (!ipcRenderer) return;

            try {
                const arrayBuffer = await firstFile.arrayBuffer();
                const result = await ipcRenderer.invoke('get-pdf-info', {
                    fileData: Array.from(new Uint8Array(arrayBuffer)),
                    fileName: firstFile.name,
                });

                if (isActive && result.success) {
                    setPdfInfo(result);
                    setCutConfig(prev => ({
                        ...prev,
                        pageWidth: Number(result.firstPage.width.toFixed(2)),
                        pageHeight: Number(result.firstPage.height.toFixed(2)),
                    }));
                }
            } catch (error) {
                if (isActive) {
                    const message = error.message?.includes("No handler registered for 'get-pdf-info'")
                        ? 'Reinicie o aplicativo para ativar a leitura automática do tamanho do PDF.'
                        : error.message;
                    setPdfInfo({ success: false, error: message });
                }
            }
        };

        loadPdfInfo();

        return () => {
            isActive = false;
            URL.revokeObjectURL(objectUrl);
        };
    }, [firstPreviewFile]);

    const getIpcRenderer = () => {
        try {
            return window.require('electron').ipcRenderer;
        } catch (error) {
            console.error('Erro ao obter ipcRenderer:', error);
            return null;
        }
    };

    const addProcessingLog = (message, type = 'info') => {
        const timestamp = new Date().toLocaleTimeString();
        setProcessingLogs(prev => [...prev, { message, type, timestamp }]);
    };

    const resetFileInput = () => {
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const clearSelectedFiles = () => {
        setSelectedFiles([]);
        setPdfPreviewUrl('');
        setPdfInfo(null);
        resetFileInput();
    };

    const selectOutputDir = async () => {
        const ipcRenderer = getIpcRenderer();
        if (!ipcRenderer) {
            alert('Funcionalidade disponível apenas no Electron');
            return;
        }

        try {
            const folder = await ipcRenderer.invoke('select-folder', 'Selecionar Pasta de Saída');
            if (folder) {
                setOutputDir(folder);
            }
        } catch (error) {
            alert('Erro ao selecionar pasta: ' + error.message);
        }
    };

    const handleFileSelect = (event) => {
        const files = Array.from(event.target.files);
        const pdfFiles = files.filter(file => 
            file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        );
        
        if (pdfFiles.length > 0) {
            const newFiles = pdfFiles.map(file => ({
                file,
                id: Date.now() + Math.random(),
                status: 'pending', // 'pending', 'processing', 'completed', 'error'
                progress: 0
            }));
            setSelectedFiles(prev => [...prev, ...newFiles]);
            setProcessingStatus('');
            setProcessingLogs([]);
        }

        event.target.value = '';
    };

    const processSingleFile = async (fileItem) => {
        const ipcRenderer = getIpcRenderer();
        if (!ipcRenderer) return false;

        // Atualizar status do arquivo
        setSelectedFiles(prev => prev.map(f => 
            f.id === fileItem.id ? { ...f, status: 'processing' } : f
        ));
        setCurrentProcessingFile(fileItem.id);

        addProcessingLog(`Iniciando processamento de: ${fileItem.file.name}`);

        try {
            // Ler o conteúdo do arquivo como ArrayBuffer
            const arrayBuffer = await fileItem.file.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            const fileDataArray = Array.from(uint8Array);

            // Registrar listener para progresso específico deste arquivo
            const progressHandler = (event, progressData) => {
                setSelectedFiles(prev => prev.map(f => 
                    f.id === fileItem.id ? { ...f, progress: progressData.percent } : f
                ));
                setProcessingStatus(progressData.status);
                addProcessingLog(`${fileItem.file.name}: ${progressData.status}`);
                if (progressData.detail) {
                    addProcessingLog(`${fileItem.file.name}: ${progressData.detail}`);
                }
            };
            ipcRenderer.on('cortar-pdf-progress', progressHandler);

            const result = await ipcRenderer.invoke('cortar-pdf', {
                fileData: fileDataArray,
                fileName: fileItem.file.name,
                outputDir: outputDir,
                unirEtiquetas: unirEtiquetas,
                cutConfig: getProcessingCutConfig()
            });

            // Remover listener
            ipcRenderer.removeListener('cortar-pdf-progress', progressHandler);

            if (result.success) {
                addProcessingLog(`✅ ${fileItem.file.name}: Processamento concluído!`);
                // Remover arquivo da lista
                setSelectedFiles(prev => prev.filter(f => f.id !== fileItem.id));
                resetFileInput();
                return true;
            } else {
                addProcessingLog(`❌ ${fileItem.file.name}: ${result.error}`, 'error');
                setSelectedFiles(prev => prev.map(f => 
                    f.id === fileItem.id ? { ...f, status: 'error' } : f
                ));
                return false;
            }
        } catch (error) {
            addProcessingLog(`❌ ${fileItem.file.name}: ${error.message}`, 'error');
            setSelectedFiles(prev => prev.map(f => 
                f.id === fileItem.id ? { ...f, status: 'error' } : f
            ));
            return false;
        } finally {
            setCurrentProcessingFile(null);
        }
    };

    const processQueue = async () => {
        if (selectedFiles.length === 0) {
            alert('Por favor, selecione pelo menos um arquivo PDF.');
            return;
        }

        if (!outputDir) {
            alert('Por favor, selecione um diretório de saída.');
            return;
        }

        setIsProcessing(true);
        setProcessingLogs([]);
        setProcessingStatus('Iniciando processamento da fila...');
        setShowProgressModal(true);

        try {
            if (processMode === 'single') {
                // Processar apenas o primeiro arquivo da fila
                const fileToProcess = selectedFiles.find(f => f.status === 'pending');
                if (fileToProcess) {
                    await processSingleFile(fileToProcess);
                }
            } else {
                // Processar todos os arquivos sequencialmente
                await processAllFiles();
            }

            setProcessingStatus('Fila de processamento concluída!');
            addProcessingLog('🎉 Fila de processamento concluída!');
        } catch (error) {
            addProcessingLog(`❌ Erro geral: ${error.message}`, 'error');
        } finally {
            setIsProcessing(false);
        }
    };

    const processSelectedFile = async (fileItem) => {
        setProcessingLogs([]);
        setProcessingStatus('Iniciando processamento...');
        setShowProgressModal(true);
        setIsProcessing(true);
        await processSingleFile(fileItem);
        setIsProcessing(false);
    };

    const processAllFiles = async () => {
        const pendingFiles = selectedFiles.filter(f => f.status === 'pending');
        setPendingFilesQueue(pendingFiles);

        for (let i = 0; i < pendingFiles.length; i++) {
            const fileItem = pendingFiles[i];
            const success = await processSingleFile(fileItem);

            if (!success) {
                // Se falhou, mostrar modal de confirmação
                setErrorFileName(fileItem.file.name);
                setShowErrorConfirm(true);

                // Aguardar resposta do usuário
                return new Promise((resolve) => {
                    const handleContinue = () => {
                        setShowErrorConfirm(false);
                        setErrorFileName('');
                        // Continuar processando os próximos arquivos
                        processRemainingFiles(i + 1, pendingFiles);
                        resolve();
                    };

                    const handleStop = () => {
                        setShowErrorConfirm(false);
                        setErrorFileName('');
                        setPendingFilesQueue([]);
                        resolve();
                    };

                    // Armazenar as funções para serem chamadas pelos botões do modal
                    window.errorConfirmContinue = handleContinue;
                    window.errorConfirmStop = handleStop;
                });
            }
        }

        setPendingFilesQueue([]);
    };

    const processRemainingFiles = async (startIndex, allFiles) => {
        for (let i = startIndex; i < allFiles.length; i++) {
            const fileItem = allFiles[i];
            const success = await processSingleFile(fileItem);
            if (!success) {
                setErrorFileName(fileItem.file.name);
                setShowErrorConfirm(true);
                break; // Parar novamente se houver outro erro
            }
        }
        setPendingFilesQueue([]);
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const files = Array.from(e.dataTransfer.files);
        const pdfFiles = files.filter(file => 
            file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        );

        if (pdfFiles.length > 0) {
            const newFiles = pdfFiles.map(file => ({
                file,
                id: Date.now() + Math.random(),
                status: 'pending',
                progress: 0
            }));
            setSelectedFiles(prev => [...prev, ...newFiles]);
            setProcessingStatus('');
            setProcessingLogs([]);
            resetFileInput();
        } else {
            alert('Por favor, selecione apenas arquivos PDF.');
        }
    };

    return (
        <div className="space-y-6">
            <div className="card">
                <h2 className={`text-2xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    ✂️ Cortar PDF em Etiquetas
                </h2>

                {/* Área de Upload */}
                <div className={`text-sm font-semibold mb-2 ${isDarkMode ? 'text-blue-300' : 'text-blue-700'}`}>
                    1. Selecione os PDFs
                </div>
                <div
                    className={`border-2 border-dashed rounded-lg p-5 text-center mb-5 transition-colors ${
                        isDarkMode
                            ? 'border-gray-600 hover:border-gray-500 bg-gray-800'
                            : 'border-gray-300 hover:border-gray-400 bg-gray-50'
                    }`}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                >
                    <div className="space-y-2">
                        <div className="text-4xl">📄</div>
                        <div>
                            <p className={`text-lg font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                                Arraste e solte um arquivo PDF aqui
                            </p>
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf"
                            multiple
                            onChange={handleFileSelect}
                            className="hidden"
                            id="pdf-file-input"
                        />
                        <label
                            htmlFor="pdf-file-input"
                            className={`inline-block px-5 py-2 rounded-lg cursor-pointer transition-colors ${
                                isDarkMode
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                    : 'bg-blue-500 hover:bg-blue-600 text-white'
                            }`}
                        >
                            Selecionar Arquivos
                        </label>
                    </div>
                </div>

                {/* Arquivos Selecionados */}
                {selectedFiles.length > 0 && (
                    <div className={`p-4 rounded-lg border mb-6 ${
                        isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-blue-50 border-blue-200'
                    }`}>
                        <div className="flex items-center justify-between mb-3">
                            <h3 className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                                Arquivos Selecionados ({selectedFiles.length})
                            </h3>
                            <button
                                onClick={clearSelectedFiles}
                                className="text-red-500 hover:text-red-700 text-sm"
                                disabled={isProcessing}
                            >
                                🗑️ Limpar Todos
                            </button>
                        </div>
                        
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                            {selectedFiles.map((fileItem) => (
                                <div 
                                    key={fileItem.id}
                                    className={`flex items-center justify-between p-3 rounded-lg border ${
                                        fileItem.status === 'processing' 
                                            ? 'bg-blue-100 border-blue-300' 
                                            : fileItem.status === 'error'
                                            ? 'bg-red-100 border-red-300'
                                            : fileItem.status === 'completed'
                                            ? 'bg-green-100 border-green-300'
                                            : isDarkMode ? 'bg-gray-700 border-gray-600' : 'bg-white border-gray-200'
                                    } ${currentProcessingFile === fileItem.id ? 'ring-2 ring-blue-500' : ''}`}
                                >
                                    <div className="flex items-center space-x-3 flex-1">
                                        <div className="text-2xl">
                                            {fileItem.status === 'processing' ? '⏳' : 
                                             fileItem.status === 'error' ? '❌' : 
                                             fileItem.status === 'completed' ? '✅' : '📄'}
                                        </div>
                                        <div className="flex-1">
                                            <p className={`font-medium text-sm ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                                                {fileItem.file.name}
                                            </p>
                                            <p className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                                                {(fileItem.file.size / 1024 / 1024).toFixed(2)} MB
                                            </p>
                                            {fileItem.status === 'processing' && (
                                                <div className="mt-1">
                                                    <div className="w-full bg-gray-200 rounded-full h-1">
                                                        <div 
                                                            className="bg-blue-600 h-1 rounded-full transition-all duration-300"
                                                            style={{ width: `${fileItem.progress}%` }}
                                                        ></div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    
                                    {fileItem.status === 'pending' && !isProcessing && (
                                        <button
                                            onClick={() => processSelectedFile(fileItem)}
                                            className="btn-secondary text-xs px-3 py-1"
                                            disabled={!preview.isValid}
                                        >
                                            Processar
                                        </button>
                                    )}
                                    
                                    {fileItem.status !== 'processing' && (
                                        <button
                                            onClick={() => {
                                                setSelectedFiles(prev => prev.filter(f => f.id !== fileItem.id));
                                                resetFileInput();
                                            }}
                                            className="text-red-500 hover:text-red-700 text-sm ml-2"
                                            disabled={isProcessing}
                                        >
                                            ✕
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Configurações */}
                <div className={`text-sm font-semibold mb-2 ${isDarkMode ? 'text-blue-300' : 'text-blue-700'}`}>
                    2. Defina a saída
                </div>
                <div className="grid md:grid-cols-2 gap-6 mb-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Pasta de Destino
                        </label>
                        <div className="flex space-x-2">
                            <input
                                type="text"
                                value={outputDir}
                                readOnly
                                placeholder="Clique em 'Selecionar Pasta' para escolher..."
                                className={`flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                    isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900'
                                }`}
                            />
                            <button
                                onClick={selectOutputDir}
                                className="btn-secondary"
                            >
                                📁
                            </button>
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Modo de Processamento
                        </label>
                        <div className="flex items-center space-x-4 mt-3">
                            <label className="flex items-center">
                                <input
                                    type="radio"
                                    name="processMode"
                                    value="single"
                                    checked={processMode === 'single'}
                                    onChange={(e) => setProcessMode(e.target.value)}
                                    className="mr-2"
                                />
                                <span className={`text-sm ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                                    Processar um por vez
                                </span>
                            </label>
                            <label className="flex items-center">
                                <input
                                    type="radio"
                                    name="processMode"
                                    value="all"
                                    checked={processMode === 'all'}
                                    onChange={(e) => setProcessMode(e.target.value)}
                                    className="mr-2"
                                />
                                <span className={`text-sm ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                                    Processar todos
                                </span>
                            </label>
                        </div>
                        <div className="flex items-center space-x-3 mt-3">
                            <input
                                type="checkbox"
                                id="unir-etiquetas"
                                checked={unirEtiquetas}
                                onChange={(e) => setUnirEtiquetas(e.target.checked)}
                                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
                            />
                            <label
                                htmlFor="unir-etiquetas"
                                className={`text-sm font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}
                            >
                                Unir todas as etiquetas em um único PDF
                            </label>
                        </div>
                    </div>
                </div>

                {/* Configuração de Corte */}
                <div className={`text-sm font-semibold mb-2 ${isDarkMode ? 'text-blue-300' : 'text-blue-700'}`}>
                    3. Escolha ou ajuste o modelo
                </div>
                <div className={`p-4 rounded-lg border mb-6 ${
                    isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
                }`}>
                    <div className="flex items-start justify-between gap-4 mb-5">
                        <div>
                            <h3 className={`font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                                Modelo e configuração
                            </h3>
                            <p className={`text-xs mt-1 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                                {loadedModelName ? `Modelo atual: ${loadedModelName}` : 'Nenhum arquivo de modelo selecionado'}
                            </p>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <span className={`text-xs font-medium ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Unidade:</span>
                                {['mm', 'cm', 'in', 'pt'].map(u => (
                                    <button
                                        key={u}
                                        type="button"
                                        onClick={() => setUnit(u)}
                                        className={`px-2 py-1 text-xs rounded font-medium transition-colors ${
                                            unit === u
                                                ? 'bg-blue-600 text-white'
                                                : isDarkMode ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                        }`}
                                    >
                                        {UNIT_LABEL[u]}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-wrap justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowSaveModelModal(true)}
                                className="btn-primary text-sm"
                                disabled={isProcessing}
                            >
                                Salvar modelo
                            </button>
                            <button
                                type="button"
                                onClick={openModelsModal}
                                className="btn-secondary text-sm"
                                disabled={isProcessing}
                            >
                                Restaurar modelo
                            </button>
                            <button
                                type="button"
                                onClick={resetCutConfig}
                                className="btn-secondary text-sm"
                                disabled={isProcessing}
                            >
                                Restaurar padrão
                            </button>
                            <button
                                type="button"
                                onClick={applyA4Preset}
                                className="btn-secondary text-sm"
                                disabled={isProcessing}
                            >
                                A4 2x2
                            </button>
                        </div>
                    </div>

                    <div className="grid lg:grid-cols-2 gap-6 items-start">
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                {[
                                    ['cutTop', 'Superior'],
                                    ['cutBottom', 'Inferior'],
                                    ['cutLeft', 'Esquerda'],
                                    ['cutRight', 'Direita'],
                                ].map(([field, label]) => (
                                    <label key={field} className="block">
                                        <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                            {label}
                                        </span>
                                        <NumericInput
                                            value={cutConfig[field]}
                                            unit={unit}
                                            min="0"
                                            onChange={(value) => updateCutConfig(field, value)}
                                            disabled={isProcessing}
                                            className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                                isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                            }`}
                                        />
                                    </label>
                                ))}
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="col-span-2">
                                    <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                        Tamanho do papel
                                    </span>
                                    <select
                                        value={PAPER_SIZES.find(p =>
                                            Math.abs(p.w - toNumber(cutConfig.pageWidth)) < 1 &&
                                            Math.abs(p.h - toNumber(cutConfig.pageHeight)) < 1
                                        )?.label || 'custom'}
                                        onChange={(e) => {
                                            const paper = PAPER_SIZES.find(p => p.label === e.target.value);
                                            if (paper) {
                                                setCutConfig(prev => ({ ...prev, pageWidth: paper.w, pageHeight: paper.h }));
                                            }
                                        }}
                                        disabled={isProcessing}
                                        className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                            isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                        }`}
                                    >
                                        <option value="custom" disabled>Personalizado</option>
                                        {PAPER_SIZES.map(p => (
                                            <option key={p.label} value={p.label}>{p.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <label className="block">
                                    <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                        Largura da página para prévia
                                    </span>
                                    <NumericInput
                                        value={cutConfig.pageWidth}
                                        unit={unit}
                                        min="0.001"
                                        onChange={(value) => updateCutConfig('pageWidth', value)}
                                        disabled={isProcessing}
                                        className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                            isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                        }`}
                                    />
                                </label>
                                <label className="block">
                                    <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                        Altura da página para prévia
                                    </span>
                                    <NumericInput
                                        value={cutConfig.pageHeight}
                                        unit={unit}
                                        min="0.001"
                                        onChange={(value) => updateCutConfig('pageHeight', value)}
                                        disabled={isProcessing}
                                        className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                            isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                        }`}
                                    />
                                </label>
                            </div>

                            <div className={`space-y-3 rounded-lg border p-3 ${
                                isDarkMode ? 'border-gray-700 bg-gray-900' : 'border-gray-200 bg-gray-50'
                            }`}>
                                <div className={`text-sm font-medium ${isDarkMode ? 'text-gray-200' : 'text-gray-800'}`}>
                                    Posição e tamanho das etiquetas
                                </div>
                                {cutConfig.labels.map((label, index) => (
                                    <div key={index}>
                                        <div className={`text-xs font-semibold mb-2 ${isDarkMode ? 'text-blue-300' : 'text-blue-700'}`}>
                                            Etiqueta {index + 1}
                                        </div>
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                        <label className="block">
                                            <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                                Posição X
                                            </span>
                                            <NumericInput
                                                value={label.x}
                                                unit={unit}
                                                min="0"
                                                onChange={(value) => updateLabelConfig(index, 'x', value)}
                                                disabled={isProcessing}
                                                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                                    isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                                }`}
                                            />
                                        </label>
                                        <label className="block">
                                            <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                                Posição Y
                                            </span>
                                            <NumericInput
                                                value={label.y}
                                                unit={unit}
                                                min="0"
                                                onChange={(value) => updateLabelConfig(index, 'y', value)}
                                                disabled={isProcessing}
                                                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                                    isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                                }`}
                                            />
                                        </label>
                                        <label className="block">
                                            <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                                Largura
                                            </span>
                                            <NumericInput
                                                value={label.w}
                                                unit={unit}
                                                min="0.001"
                                                onChange={(value) => updateLabelConfig(index, 'w', value)}
                                                disabled={isProcessing}
                                                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                                    isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                                }`}
                                            />
                                        </label>
                                        <label className="block">
                                            <span className={`block text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                                Altura
                                            </span>
                                            <NumericInput
                                                value={label.h}
                                                unit={unit}
                                                min="0.001"
                                                onChange={(value) => updateLabelConfig(index, 'h', value)}
                                                disabled={isProcessing}
                                                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                                    isDarkMode ? 'bg-gray-700 text-white border-gray-600' : 'bg-white text-gray-900 border-gray-300'
                                                }`}
                                            />
                                        </label>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="lg:sticky lg:top-4">
                            {pdfPreviewUrl && (
                                <div className={`rounded-lg border p-3 mb-4 ${isDarkMode ? 'bg-gray-900 border-gray-700' : 'bg-gray-50 border-gray-200'}`}>
                                    <div className={`flex items-center justify-between gap-3 mb-2 text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                        <span>PDF selecionado</span>
                                        {pdfInfo?.success && (
                                            <span>
                                                Página 1: {fmt(pdfInfo.firstPage.width, unit)} x {fmt(pdfInfo.firstPage.height, unit)} {UNIT_LABEL[unit]}
                                            </span>
                                        )}
                                    </div>
                                    <div className="h-80 overflow-hidden rounded border border-gray-300 bg-white">
                                        <object
                                            data={`${pdfPreviewUrl}#page=1&zoom=page-fit`}
                                            type="application/pdf"
                                            className="w-full h-full"
                                            aria-label="Primeira página do PDF selecionado"
                                        >
                                            <div className="p-4 text-sm text-gray-700">
                                                Não foi possível exibir o PDF embutido nesta tela.
                                            </div>
                                        </object>
                                    </div>
                                    {pdfInfo && !pdfInfo.success && (
                                        <div className="mt-2 text-sm text-red-500">
                                            Não foi possível ler o tamanho da primeira página: {pdfInfo.error}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className={`rounded-lg border p-3 ${isDarkMode ? 'bg-gray-900 border-gray-700' : 'bg-gray-50 border-gray-200'}`}>
                                <div className={`mb-2 text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                    Mapa do corte aplicado
                                </div>
                                <div className="aspect-[1.35/1] w-full">
                                    <svg
                                        viewBox={`0 0 ${preview.pageWidth || 1} ${preview.pageHeight || 1}`}
                                        className="w-full h-full"
                                        role="img"
                                        aria-label="Prévia do corte"
                                    >
                                        <rect x="0" y="0" width={preview.pageWidth} height={preview.pageHeight} fill={isDarkMode ? '#111827' : '#ffffff'} stroke="#94a3b8" strokeWidth="3" />
                                        <rect
                                            x={preview.cutLeft}
                                            y={preview.cutTop}
                                            width={preview.usableWidth}
                                            height={preview.usableHeight}
                                            fill={isDarkMode ? '#1f2937' : '#dbeafe'}
                                            stroke="#2563eb"
                                            strokeWidth="3"
                                        />
                                        {cutConfig.labels.map((label, index) => {
                                            const x = preview.cutLeft + toNumber(label.x);
                                            const y = preview.cutTop + toNumber(label.y);
                                            const width = toNumber(label.w);
                                            const height = toNumber(label.h, preview.usableHeight);
                                            const isLabelValid = x >= preview.cutLeft && y >= preview.cutTop && width > 0 && height > 0 && x + width <= preview.cutLeft + preview.usableWidth && y + height <= preview.cutTop + preview.usableHeight;
                                            return (
                                                <g key={index}>
                                                    <rect
                                                        x={x}
                                                        y={y}
                                                        width={Math.max(0, width)}
                                                        height={Math.max(0, height)}
                                                        fill={isLabelValid ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.45)'}
                                                        stroke={isLabelValid ? '#16a34a' : '#dc2626'}
                                                        strokeWidth="3"
                                                    />
                                                    <text
                                                        x={x + Math.max(16, width / 2)}
                                                        y={y + 36}
                                                        textAnchor="middle"
                                                        fontSize="24"
                                                        fill={isDarkMode ? '#ffffff' : '#111827'}
                                                    >
                                                        {index + 1}
                                                    </text>
                                                </g>
                                            );
                                        })}
                                    </svg>
                                </div>
                                <div className={`mt-3 text-sm space-y-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                                    <div>Área útil: {fmt(preview.usableWidth, unit)} x {fmt(preview.usableHeight, unit)} {UNIT_LABEL[unit]}</div>
                                    <div>Saída: {cutConfig.labels.length} etiqueta(s) por página</div>
                                    {!preview.isValid && (
                                        <div className="text-red-500 font-medium">
                                            Ajuste os valores: há corte ou etiqueta fora da área útil.
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Resumo dos arquivos que serão gerados */}
                {selectedFiles.length > 0 && (
                    <details className={`p-4 rounded-lg mb-6 ${
                        isDarkMode ? 'bg-gray-800' : 'bg-blue-50'
                    }`}>
                        <summary className={`font-medium cursor-pointer ${isDarkMode ? 'text-blue-300' : 'text-blue-900'}`}>
                            Ver detalhes dos arquivos de saída
                        </summary>
                        <div className={`text-sm space-y-2 mt-3 ${isDarkMode ? 'text-blue-200' : 'text-blue-800'}`}>
                            <div>
                                <strong>Modo de processamento:</strong> {processMode === 'single' ? 'Um arquivo por vez' : 'Todos os arquivos sequencialmente'}
                            </div>
                            <div>
                                <strong>Formato de saída:</strong> {unirEtiquetas ? 'PDF único por arquivo processado' : 'Etiquetas individuais por arquivo processado'}
                            </div>
                            <div className="mt-3">
                                <strong>Arquivos de saída esperados:</strong>
                                <div className="ml-4 mt-2 space-y-1">
                                    {selectedFiles.map((fileItem, index) => {
                                        const baseFileName = fileItem.file.name.replace(/\.pdf$/i, '');
                                        return (
                                            <div key={fileItem.id} className="flex items-center space-x-2">
                                                <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                                    {index + 1}
                                                </span>
                                                <span>
                                                    {unirEtiquetas ? (
                                                        `${baseFileName}_etiquetas.pdf`
                                                    ) : (
                                                        `etiqueta_1.pdf, etiqueta_2.pdf, ... (de ${fileItem.file.name})`
                                                    )}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </details>
                )}

                {/* Botões de ação */}
                <div className="flex items-center justify-between gap-3">
                    <span className={`text-sm font-semibold ${isDarkMode ? 'text-blue-300' : 'text-blue-700'}`}>
                        4. Processe os arquivos
                    </span>
                    <div className="flex space-x-3">
                    <button
                        onClick={() => {
                            clearSelectedFiles();
                            setOutputDir('');
                            setProcessingLogs([]);
                            setProcessingStatus('');
                        }}
                        className="btn-secondary"
                        disabled={isProcessing}
                    >
                        🔄 Limpar Tudo
                    </button>
                    <button
                        onClick={processQueue}
                        className="btn-primary"
                        disabled={selectedFiles.length === 0 || isProcessing || !outputDir || !preview.isValid}
                    >
                        {isProcessing ? '⏳ Processando...' : 
                         processMode === 'single' ? '✂️ Processar Próximo' : '✂️ Processar Todos'}
                    </button>
                    </div>
                </div>
            </div>

            {/* Modal para salvar modelo */}
            {showSaveModelModal && (
                <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
                    <div className={`rounded-xl shadow-2xl max-w-md w-full p-6 ${
                        isDarkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'
                    }`}>
                        <h3 className="text-lg font-semibold">Salvar modelo de corte</h3>
                        <p className={`text-sm mt-1 mb-5 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                            O modelo ficará disponível na biblioteca deste aplicativo.
                        </p>
                        <label className="block">
                            <span className="block text-sm font-medium mb-2">Nome do modelo</span>
                            <input
                                type="text"
                                autoFocus
                                value={modelName}
                                onChange={(event) => setModelName(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter' && normalizeModelName(modelName)) {
                                        saveCutConfigModel();
                                    }
                                }}
                                placeholder="Ex.: Mercado Livre 4 etiquetas"
                                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 ${
                                    isDarkMode ? 'bg-gray-700 border-gray-600' : 'bg-white border-gray-300'
                                }`}
                            />
                        </label>
                        {modelName && (
                            <div className={`text-xs mt-2 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                                Arquivo: {normalizeModelName(modelName) || 'nome-invalido'}.json
                            </div>
                        )}
                        <div className="flex justify-end gap-3 mt-6">
                            <button type="button" onClick={() => setShowSaveModelModal(false)} className="btn-secondary">
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={saveCutConfigModel}
                                disabled={!normalizeModelName(modelName)}
                                className="btn-primary disabled:opacity-50"
                            >
                                Salvar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal da biblioteca de modelos */}
            {showModelsModal && (
                <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
                    <div className={`rounded-xl shadow-2xl max-w-2xl w-full p-6 ${
                        isDarkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'
                    }`}>
                        <div className="flex items-center justify-between mb-5">
                            <div>
                                <h3 className="text-lg font-semibold">Modelos salvos</h3>
                                <p className={`text-sm mt-1 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                                    Selecione um modelo para aplicar suas configurações.
                                </p>
                            </div>
                            <button type="button" onClick={() => setShowModelsModal(false)} className="text-2xl text-gray-400 hover:text-gray-600">
                                ×
                            </button>
                        </div>
                        <div className="space-y-2 max-h-96 overflow-y-auto">
                            {isLoadingModels && <div className="text-sm text-gray-500 py-8 text-center">Carregando modelos...</div>}
                            {!isLoadingModels && savedModels.length === 0 && (
                                <div className={`rounded-lg border border-dashed p-8 text-center text-sm ${
                                    isDarkMode ? 'border-gray-600 text-gray-400' : 'border-gray-300 text-gray-500'
                                }`}>
                                    Nenhum modelo salvo.
                                </div>
                            )}
                            {!isLoadingModels && savedModels.map(model => (
                                <button
                                    key={model.fileName}
                                    type="button"
                                    onClick={() => loadCutConfigModel(model.fileName)}
                                    className={`w-full flex items-center justify-between gap-4 rounded-lg border p-4 text-left transition-colors ${
                                        isDarkMode
                                            ? 'border-gray-700 hover:bg-gray-700'
                                            : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50'
                                    }`}
                                >
                                    <span>
                                        <span className="block font-medium">{model.name}</span>
                                        <span className={`block text-xs mt-1 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                                            {new Date(model.updatedAt).toLocaleString('pt-BR')}
                                        </span>
                                    </span>
                                    <span className="text-blue-500 font-medium text-sm">Usar modelo</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de progresso */}
            {showProgressModal && (
                <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-40 p-4">
                    <div className={`rounded-xl shadow-2xl max-w-2xl w-full p-6 ${
                        isDarkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'
                    }`}>
                        <div className="flex items-start justify-between gap-4 mb-5">
                            <div>
                                <h3 className="text-lg font-semibold">Progresso do processamento</h3>
                                <div className={`flex items-center mt-2 text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                                    {isProcessing && <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500 mr-2"></div>}
                                    <span>{isProcessing ? processingStatus : 'Processamento finalizado.'}</span>
                                </div>
                            </div>
                            {!isProcessing && (
                                <button type="button" onClick={() => setShowProgressModal(false)} className="text-2xl text-gray-400 hover:text-gray-600">
                                    ×
                                </button>
                            )}
                        </div>
                        <div className={`rounded-lg p-4 max-h-72 overflow-y-auto ${isDarkMode ? 'bg-gray-900' : 'bg-gray-50'}`}>
                            {processingLogs.map((log, index) => (
                                <div key={index} className={`text-sm mb-1 ${
                                    log.type === 'error' ? 'text-red-600' : (isDarkMode ? 'text-gray-300' : 'text-gray-700')
                                }`}>
                                    <span className="text-gray-400">[{log.timestamp}]</span> {log.message}
                                </div>
                            ))}
                        </div>
                        {!isProcessing && (
                            <div className="flex justify-end mt-5">
                                <button type="button" onClick={() => setShowProgressModal(false)} className="btn-primary">
                                    Concluir
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Modal de Confirmação de Erro */}
            {showErrorConfirm && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className={`p-6 rounded-lg shadow-xl max-w-md w-full mx-4 ${
                        isDarkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'
                    }`}>
                        <div className="flex items-center mb-4">
                            <div className="text-2xl mr-3">⚠️</div>
                            <h3 className="text-lg font-semibold">Erro no Processamento</h3>
                        </div>

                        <p className={`mb-6 ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                            Ocorreu um erro ao processar o arquivo <strong>{errorFileName}</strong>.
                            Deseja continuar processando os próximos arquivos da fila?
                        </p>

                        <div className="flex justify-end space-x-3">
                            <button
                                onClick={() => window.errorConfirmStop && window.errorConfirmStop()}
                                className={`px-4 py-2 rounded-lg transition-colors ${
                                    isDarkMode
                                        ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                                        : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                                }`}
                            >
                                Parar Processamento
                            </button>
                            <button
                                onClick={() => window.errorConfirmContinue && window.errorConfirmContinue()}
                                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                            >
                                Continuar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CortarPDFTab;
