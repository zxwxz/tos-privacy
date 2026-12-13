# 台美股雷達

為手機設計的收盤選股工具，支援台股上市、上櫃、NYSE、NASDAQ。能切換日 K 和月 K，將六項條件分別開關，也能指定至少要符合幾項。

## 在自己的 ChatGPT 安裝

1. 點[下載程式 ZIP](https://github.com/zxwxz/tos-privacy/archive/refs/heads/stock-radar.zip)。保留 ZIP 即可，不用另外下載歷史檔。
2. 開啟網頁版 [ChatGPT](https://chatgpt.com/)，用支援 [Sites](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) 的帳號上傳 ZIP，貼上以下指令。

> @Sites 請解壓這份專案，依 INSTALL.md 建立一個僅我可用的私人台美股雷達。保留手機介面，綁定私人 R2，執行測試後發布並給我網址。先確認四市場可取得最近收盤，再往前補歷史。完成逐市場的實際寫入、讀回和重跑驗證後，幫我建立每日收盤更新。尚未通過驗證的部分請明列。

3. 開啟新網址。第一次使用如果還沒有報價，選市場後點「從最近收盤往前補歷史」。可暫停，之後繼續補。一般網頁操作時，關閉頁面會停止繼續抓取。每天無人值守更新需另在擁有網站的帳號啟用與驗證。

## 查詢

- 左右滑動條件數字，或輕點直接輸入。每個方塊有獨立開關。
- 選「至少符合幾項」，可另選截止日，然後執行篩選。預設排除未完 K。
- 點欄位名稱切換排序方向。先排序所有命中結果，再按每頁 10 檔顯示。點股票可看走勢及條件明細。
- 模板按市場與週期分開儲存在目前的瀏覽器。行情則儲存在該站的私人 R2。

## 資料與限制

此專案只帶預設條件、交易日索引和程式。股名和價格由站內向 [TWSE](https://www.twse.com.tw/)、[TPEx](https://www.tpex.org.tw/)、[Nasdaq Trader](https://www.nasdaqtrader.com/) 和 [DoltHub](https://www.dolthub.com/repositories/post-no-preference/stocks) 取得。索引從 2023 年 12 月起，後續按日期補收。第一次回補需要時間。來源延遲、休市或歷史長度不足時，結果可能不完整，請看頁面列出的最後交易日。資料僅供研究，屬收盤行情。

## 建置與維護

先用新站的專案編號建置，再跑測試。詳見 [INSTALL.md](INSTALL.md)。前端在手機執行計算，Worker 處理資料來源與儲存。執行環境需要私有存取控制和 R2，請維持網站僅限擁有者的設定。僅透過 GitHub Pages 提供靜態檔案無法執行更新服務。

```sh
node build.mjs "$PROJECT_ID"
node --test tests/*.mjs
```
