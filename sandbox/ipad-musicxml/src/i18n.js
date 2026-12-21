const columns = ['prototype','language','library','private','heading','fileTip','choose','sample','cancel','importing','bad','notReady','original','four','measure','jump','prev','next','backup','scoreRegion'];
const offlineCopy={
  'zh-Hant':{save:'儲存在此裝置',recheck:'重新檢查離線',ready:'離線可開啟','record-missing':'找不到完整的本機存檔。請從備份重新匯入。','shell-missing':'譜已儲存，應用程式快取尚未齊全。','save-failed':'無法儲存在此裝置。請先匯出備份。',insecure:'這個 HTTP 網址只供試用，離線重開未啟用。',empty:'尚無本機存檔。'},
  ja:{save:'端末に保存',recheck:'オフラインを再確認',ready:'オフラインで開ける','record-missing':'端末の保存データがありません。バックアップから読み込んでください。','shell-missing':'楽譜は保存済みですが、キャッシュが不完全です。','save-failed':'端末に保存できません。バックアップを出力してください。',insecure:'この HTTP URL は試用専用です。オフラインでの再表示は使えません。',empty:'端末の保存データはありません。'},
  en:{save:'Save on this device',recheck:'Recheck offline',ready:'Available offline','record-missing':'Saved score missing or incomplete. Re-import from a backup.','shell-missing':'Score saved, but the app cache is incomplete.','save-failed':'Could not save on this device. Export a backup first.',insecure:'This HTTP address is for preview only. Offline reopening is disabled.',empty:'No saved scores on this device.'}
};
const simulator = {
  'zh-Hant':{simulation:'同步演練',simulated:'模擬：未上傳',simulateConflict:'模擬版本衝突',simulateRetry:'模擬重送',conflict:'版本有衝突。本機譜沒有被覆寫。',replayed:'重送成功辨識，沒有再次寫入。',keepLocal:'保留本機譜',kept:'已保留本機譜，可匯出備份。'},
  ja:{simulation:'同期の模擬テスト',simulated:'模擬：送信なし',simulateConflict:'版の競合を試す',simulateRetry:'再送を試す',conflict:'版が競合しています。端末の楽譜は上書きされていません。',replayed:'再送を検出しました。二重に保存していません。',keepLocal:'端末の楽譜を保持',kept:'端末の楽譜を保持しました。バックアップを出力できます。'},
  en:{simulation:'Sync simulation',simulated:'Simulated: not uploaded',simulateConflict:'Simulate a conflict',simulateRetry:'Simulate a retry',conflict:'Versions conflict. Your local score has not been overwritten.',replayed:'Retry recognized. No duplicate write.',keepLocal:'Keep local score',kept:'Local score kept. You can export a backup.'}
};
const values = {
  'zh-Hant':['原型','語言','選譜','只在這台裝置處理，未上傳。','iPad 匯入 MusicXML','從「檔案」選擇已有 TAB 的 MusicXML。','選擇 MusicXML','試用內建假譜','取消','匯入中…','無法讀取或顯示此譜。請選擇 MusicXML 檔案（.musicxml 或 .xml）。原本的譜仍保留。','離線尚未驗證','原譜','四弦版','小節','跳到小節','上一段','下一段','匯出備份','貝斯 TAB'],
  ja:['試作版','言語','楽譜を選ぶ','この端末内のみで処理します。未アップロード。','iPad で MusicXML を読み込む','「ファイル」から TAB 付きの MusicXML を選択。','MusicXML を選択','サンプルを試す','中止','読み込み中…','楽譜を読み込めません。MusicXML ファイル（.musicxml または .xml）を選択してください。元の楽譜は残っています。','オフライン未確認','原譜','4弦版','小節','小節へ移動','前へ','次へ','バックアップを出力','ベース TAB'],
  en:['Prototype','Language','Choose a score','Processed on this device. Not uploaded.','Import MusicXML on iPad','Choose MusicXML with existing TAB from Files.','Choose MusicXML','Try the built-in sample','Cancel','Importing…','Could not read or render this score. Choose a MusicXML file (.musicxml or .xml). Existing scores remain.','Offline not yet verified','Original','4-string','Measure','Jump to measure','Previous','Next','Export backup','Bass TAB']
};
export const locale = (lang) => lang.startsWith('ja') ? 'ja' : lang.startsWith('en') ? 'en' : 'zh-Hant';
export function copy(lang,key) { return values[lang]?.[columns.indexOf(key)] ?? offlineCopy[lang]?.[key] ?? simulator[lang]?.[key] ?? key; }
