const columns = ['prototype','library','private','heading','fileTip','choose','sample','cancel','importing','bad','notReady','original','four','measure','jump','prev','next','backup','scoreRegion'];
const values = ['原型','選譜','只在這台裝置處理，未上傳。','iPad 匯入 MusicXML','從「檔案」選擇已有 TAB 的 MusicXML。','選擇 MusicXML','試用內建假譜','取消','匯入中…','無法讀取或顯示此譜。請選擇 MusicXML 檔案（.musicxml 或 .xml）。原本的譜仍保留。','離線尚未驗證','原譜','四弦版','小節','跳到小節','上一段','下一段','匯出備份','貝斯 TAB'];
const offlineCopy = {save:'儲存在此裝置',recheck:'重新檢查離線',ready:'離線可開啟','record-missing':'找不到完整的本機存檔。請從備份重新匯入。','shell-missing':'譜已儲存，應用程式快取尚未齊全。','save-failed':'無法儲存在此裝置。請先匯出備份。',insecure:'這個 HTTP 網址只供試用，離線重開未啟用。',empty:'尚無本機存檔。'};
const simulator = {simulation:'同步演練',simulated:'模擬：未上傳',simulateConflict:'模擬版本衝突',simulateRetry:'模擬重送',conflict:'版本有衝突。本機譜沒有被覆寫。',replayed:'重送成功辨識，沒有再次寫入。',keepLocal:'保留本機譜',kept:'已保留本機譜，可匯出備份。'};
export function copy(key) { return values[columns.indexOf(key)] ?? offlineCopy[key] ?? simulator[key] ?? key; }
