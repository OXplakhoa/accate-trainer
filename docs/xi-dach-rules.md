# Luật Xì Dách (bản engine hiện tại)

> **Người dùng đã chốt 2027-01-01**: các mặc định trong mục 5 (gồm cháy từ 28 điểm thua gấp đôi, hai bên cùng quắc thì hòa, Át 1/10/11 khi có 2–3 lá), và **nhà cái xét người đầu tiên là lộ bài với cả bàn**, sau đó vẫn được rút thêm để xét những người còn lại.

Tài liệu tóm tắt nhanh luật xì dách đang chạy trong `src/xidach/`. Mọi con số đều nằm trong `XiDachRules` để dễ chỉnh khi bạn chốt luật nhà.

## 1. Bàn chơi & chia bài

- Dùng **1 bộ bài 52 lá**, xào lại mới mỗi ván.
- Chơi từ **2 đến 10 ghế**: 1 người làm **nhà cái**, những người còn lại đặt cược đấu trực tiếp với nhà cái.
- Mỗi người được chia 2 lá (chia từng lá một theo chiều kim đồng hồ từ ghế sau nhà cái, nhà cái nhận cuối).
- **Xoay cái**: mặc định kiểu xoay (`rotate`), mỗi ghế làm cái **3 ván liên tiếp** rồi chuyển sang ghế kế tiếp. Có thể đổi sang cố định (`fixed`).

## 2. Cách tính điểm & bài đặc biệt

- Lá `2`–`9`: đúng số nút. Lá `10, J, Q, K`: tính **10**.
- Lá **Át (A)**:
  - Khi cầm **2 hoặc 3 lá**: mỗi lá Át được tính **1, 10 hoặc 11**, tự chọn tổ hợp đẹp nhất `<= 21` (ví dụ `A + 5 + 6 = 21` vì Át tính 10; `A + A + A = 21` vì `10 + 10 + 1`).
  - Từ **4 lá trở lên** (`aceSmallFrom = 4`): mọi lá Át đều chỉ tính **1**.
- **Bài đặc biệt** và thứ tự mạnh dần:
  1. **Xì bàn**: đúng 2 lá, cả 2 đều là Át.
  2. **Xì dách**: đúng 2 lá, 1 Át + 1 lá 10/J/Q/K.
  3. **Ngũ linh**: đủ 5 lá mà tổng `<= 21`. Hai bên cùng ngũ linh thì **bên ít điểm hơn thắng**, bằng điểm thì hòa.
  4. **Điểm thường** (`<= 21`): ai cao điểm hơn thắng, bằng điểm thì hòa.
  5. **Quắc** (`> 21`): thua bài `<= 21`. Hai bên cùng quắc thì mặc định **hòa** (`bothBustPush = true`).
- Hai bên cùng xì bàn hoặc cùng xì dách: **hòa**.

## 3. Diễn biến một ván

1. **Lật ngay sau khi chia**: ai có **xì bàn / xì dách** thì lật ngay.
   - Nếu **nhà cái** có xì bàn/xì dách: ván kết thúc ngay, so bài và thanh toán với cả bàn (người chơi có xì bàn vẫn thắng nhà cái xì dách).
   - Nếu chỉ **người chơi** có: người đó ăn ngay với nhà cái, các ghế còn lại vẫn đánh tiếp.
2. **Lượt người chơi** (theo chiều kim đồng hồ sau nhà cái): chọn **rút bài** (`hit`) hoặc **dằn bài** (`stand`).
   - Dưới **17 điểm** (`playerMin`) thì **bắt buộc rút**, không cho dằn — nên không bao giờ có bài "non".
   - Rút quá 21 (**quắc**) hoặc đủ **5 lá** thì tự dừng lượt. Người quắc vẫn **úp bài im lặng** cho tới khi nhà cái xét, người khác trên bàn không biết họ quắc hay dằn.
3. **Lượt nhà cái**:
   - Dưới **16 điểm** (`dealerMin`) thì **bắt buộc rút**.
   - Từ **16 điểm** trở lên, nhà cái có thể: **rút tiếp** (`hit`), **xét bài** (`check`) một hoặc vài người chơi bất kỳ rồi vẫn được rút tiếp cho những người còn lại, hoặc **xét tất cả** (`checkAll`) để chốt ván.
   - **Xét người đầu tiên là nhà cái lật bài**: cả bàn thấy bài nhà cái từ lúc đó, kể cả lá rút thêm sau này. Bài của người chưa bị xét vẫn úp. Người chơi đã xong lượt nên không rút thêm được nữa.
   - Nếu nhà cái **quắc** hoặc rút đủ **5 lá**: tự động lật bài và thanh toán cho tất cả người chưa xét.

## 4. Hệ số trả thưởng & tiền chip

- **Hệ số theo bài thắng** (dù người chơi hay nhà cái thắng): xì bàn `2x`, xì dách `2x`, ngũ linh `2x`, điểm thường `1x`.
- **Cháy bài (`burnAt = 28`)** *(đã chốt)*: bài thua có tổng `>= 28` phải trả `2x` (`burnMultiplier`). Tắt bằng cách đặt `burnAt: null`.
- **Chip nguyên, không âm, bảo toàn tổng chip mỗi ván**:
  - Khi nhà cái không đủ chip trả, nhà cái trả **theo thứ tự ghế sau nhà cái** cho tới khi về `0`, phần thiếu được ghi nhận vào `shortfall`.
  - Tương tự, nếu người chơi thua kèo nhân (`2x`) vượt quá stack đang có, người chơi chỉ trả tối đa số chip mình có (stack về `0`), phần thiếu ghi vào `shortfall`.

## 5. Bảng tùy chọn (`XiDachRules`)

| Tùy chọn | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `dealerMode` | `'rotate'` | `'rotate'` xoay cái theo lượt, `'fixed'` một người làm cái suốt |
| `roundsPerDealer` | `3` | Số ván liên tiếp mỗi người làm cái khi xoay |
| `playerMin` | `17` | Điểm tối thiểu người chơi được dằn |
| `dealerMin` | `16` | Điểm tối thiểu nhà cái được xét bài |
| `maxCards` | `5` | Số lá tối đa mỗi tay (đủ 5 lá `<= 21` là ngũ linh) |
| `aceSmallFrom` | `4` | Từ số lá này trở đi, Át chỉ tính 1 |
| `payouts.xiBan` | `2` | Hệ số ăn xì bàn |
| `payouts.xiDach` | `2` | Hệ số ăn xì dách |
| `payouts.nguLinh` | `2` | Hệ số ăn ngũ linh |
| `payouts.normal` | `1` | Hệ số ăn điểm thường |
| `bothBustPush` | `true` | Hai bên cùng quắc thì hòa (`false` = nhà cái ăn) |
| `burnAt` | `28` | Ngưỡng cháy bài (`null` = tắt hẳn luật cháy) |
| `burnMultiplier` | `2` | Hệ số đền khi cháy bài |

## 6. Chưa chốt (luật nhà cần bạn xác nhận)

- **Cháy gặp ngũ linh**: hiện tại lấy `max(nguLinh, burnMultiplier)` (mặc định vẫn `2x`), không cộng dồn thành `4x`. Có cần nhân dồn không?
- **Thứ tự trả tiền khi nhà cái thiếu chip trong cùng một lượt xét nhiều người**: hiện tại thanh toán lần lượt theo thứ tự ghế sau nhà cái. Bạn có muốn nhà cái thu tiền từ người thua trước rồi mới lấy tổng đó trả cho người thắng không?
- **Giới hạn đặt cược trước kèo `2x`**: hiện tại cho phép cược tối đa bằng toàn bộ stack (nếu thua `2x` thì mất sạch stack và ghi `shortfall`). Có muốn giới hạn cược tối đa ở mức `stack / maxMultiplier` để người chơi không bao giờ thiếu tiền trả kèo `2x` không?
- **Chuyển cái sớm khi nhà cái cháy túi**: nếu nhà cái còn `0` chip trước khi hết `roundsPerDealer`, có tự chuyển cái sang ghế kế tiếp luôn hay vẫn chờ đủ 3 ván (hoặc rebuy)?
- **Hệ số xì bàn**: nhiều sới tính xì bàn ăn `3x` hoặc `2x` còn xì dách `2x` — hiện đang để cả hai đều `2x`.
- **Ngũ linh có ăn xì dách/xì bàn không**: hiện tại `xì bàn > xì dách > ngũ linh` (đúng luật phổ biến), xác nhận xem bàn nhà bạn có ngoại lệ nào không.

## 7. Phần tính xác suất (`src/xidach/advice.ts`)

- Chỉ dùng những lá người đang xem nhìn thấy, không đọc trộm bài úp.
- **Người chơi**: % thắng / hòa / thua và EV (tính theo số lần cược) khi **dằn** và khi **rút**.
- **Nhà cái**: cũng các con số đó cho **từng người** chưa xét, so giữa **xét ngay** và **rút thêm rồi xét**.
- **Giả định**: người chơi rút dưới 17 và dằn từ 17; nhà cái rút dưới 16 rồi xét hết. Ai hay rút liều ở 17–18 sẽ lệch một chút so với con số này.
- Số "rút thêm rồi xét" của nhà cái là gần đúng: coi lá rút và bài úp của người chơi là độc lập.
