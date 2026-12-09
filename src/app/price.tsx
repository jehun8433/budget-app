import { useEffect, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as core from "../../sheet/core";
import TopBar from "../ui/TopBar";
import Txt from "../ui/Txt";
import Button from "../ui/Button";
import Pressy from "../ui/Pressy";
import Sheet from "../ui/Sheet";
import InputSheet from "../ui/InputSheet";
import { useLedger } from "../state/ledger";
import { LedgerError } from "../api";
import { pickReceiptImage } from "../receipt";
import { toDateString } from "../utils";
import type { ItemRow, PriceTagUnit, PriceTagValue } from "../types";
import { colors, font, radius } from "../theme";

const STORE_KEY = "price-store-v1";
const noOutline =
  Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : {};
const won = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "-"
    : Math.round(n).toLocaleString("ko-KR") + "원";
const perText = (u: PriceTagUnit) =>
  u.per === null
    ? ""
    : `${u.perLabel} ${u.per.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}원`;
const sizeText = (v: PriceTagValue) => {
  if (v.unit === "개") return v.pack > 1 ? `${v.pack}개` : "";
  const one = v.size
    ? v.size >= 1000 && v.size % 100 === 0
      ? `${v.size / 1000}${v.unit === "ml" ? "L" : "kg"}`
      : `${v.size}${v.unit}`
    : "용량 모름";
  return v.pack > 1 ? `${one}×${v.pack}` : one;
};

interface Card {
  id: number;
  v: PriceTagValue;
  saved: boolean;
}

/** 가격표 찍기: 행사·묶음을 실제 단가로 바꾸고, 여러 개 찍으면 어느 쪽이 싼지 */
export default function PriceScreen() {
  const L = useLedger();
  const [store, setStore] = useState("");
  const [cards, setCards] = useState<Card[]>([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Card | null>(null);
  const [failed, setFailed] = useState<string[] | null>(null);
  const nextId = useRef(1);
  const cardsRef = useRef(cards);
  const storeRef = useRef(store);
  useEffect(() => {
    cardsRef.current = cards;
    storeRef.current = store;
  }, [cards, store]);

  useEffect(() => {
    AsyncStorage.getItem(STORE_KEY)
      .then((s) => s && setStore(s))
      .catch(() => {});
  }, []);

  // 찍은 가격은 화면을 떠날 때 '품목기록' 탭에 한꺼번에 (기다리지 않음)
  const flush = () => {
    const todo = cardsRef.current.filter((c) => !c.saved && c.v.price);
    if (!todo.length || !L.backend) return;
    const today = toDateString(new Date());
    const rows: ItemRow[] = todo.map(({ v }) => {
      const u = core.tagUnit(v);
      return {
        date: today,
        store: storeRef.current.trim() || v.store,
        name: v.name,
        baseName: v.baseName,
        brand: v.brand,
        size: v.unit === "개" ? null : v.size,
        unit: v.unit,
        pack: v.pack,
        qty: 1,
        amount:
          v.promoPrice && v.price && v.promoPrice < v.price
            ? v.promoPrice
            : v.price,
        promo: v.promo,
        perPack: u?.perPack ?? null,
        per: u?.per ?? null,
        perLabel: u?.perLabel ?? "",
        source: "가격표",
        who: L.config.me,
        link: "",
      };
    });
    const ids = new Set(todo.map((c) => c.id));
    setCards((cs) =>
      cs.map((c) => (ids.has(c.id) ? { ...c, saved: true } : c)),
    );
    L.backend.itemsAdd(rows).catch(() => {}); // 기록용이라 실패해도 비교에는 영향 없음
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => flushRef.current(), []);

  const saveStore = (s: string) => {
    setStore(s);
    AsyncStorage.setItem(STORE_KEY, s).catch(() => {});
  };

  const shoot = async () => {
    setError("");
    const image = await pickReceiptImage();
    if (!image || !L.backend) return;
    setReading(true);
    try {
      const res = await L.backend.ocrPriceTag(image);
      if (!res.merged) {
        setFailed(
          res.results
            .filter((r) => !r.ok)
            .map(
              (r) => `${r.model.split("/").pop()} · ${r.error || "읽지 못함"}`,
            ),
        );
        return;
      }
      const v = res.merged;
      if (!storeRef.current && v.store) saveStore(v.store);
      setCards((cs) => [...cs, { id: nextId.current++, v, saved: false }]);
    } catch (e: any) {
      if (e instanceof LedgerError && e.code === "OCR_NO_KEY")
        router.push("/ocr");
      else if (e instanceof LedgerError && e.code === "OUTDATED")
        setError(
          "시트 코드가 아직 새 버전이 아니에요. 10분쯤 뒤에 다시 해 주세요.",
        );
      else setError(e?.message || "가격표를 읽지 못했어요");
    } finally {
      setReading(false);
    }
  };

  // 같은 단위(ml/g/개)끼리 단가 비교
  const units = cards.map((c) => core.tagUnit(c.v));
  const cheapest: Record<string, number> = {};
  const kinds: Record<string, number> = {};
  cards.forEach((c, i) => {
    const per = units[i]?.per;
    if (per === null || per === undefined) return;
    kinds[c.v.unit] = (kinds[c.v.unit] || 0) + 1;
    if (cheapest[c.v.unit] === undefined || per < cheapest[c.v.unit])
      cheapest[c.v.unit] = per;
  });

  const num = (s: string) => {
    const n = Number(String(s).replace(/[^\d.]/g, ""));
    return isFinite(n) && n > 0 ? n : null;
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.bgGray }}
      edges={["top"]}
    >
      <TopBar title="가격표 비교" close bg={colors.bgGray} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 140, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.storeBox}>
          <Txt v="label" color={colors.text3} style={{ flexShrink: 0 }}>
            가게
          </Txt>
          <TextInput
            style={[styles.storeInput, noOutline]}
            value={store}
            onChangeText={saveStore}
            placeholder="예: 이마트 (선택)"
            placeholderTextColor={colors.text4}
          />
        </View>

        {!cards.length && !reading && (
          <View style={styles.empty}>
            <Txt style={{ fontSize: 40 }}>🏷️</Txt>
            <Txt v="body" weight="700" align="center">
              가격표를 찍어 보세요
            </Txt>
            <Txt v="label" color={colors.text3} align="center">
              1+1·2+1 같은 행사와 묶음을 계산해서{"\n"}실제 개당 가격과
              100ml·100g당 가격을 보여 줘요.{"\n"}두 개 이상 찍으면 어느 쪽이
              싼지 비교해요.
            </Txt>
          </View>
        )}

        {cards.map((c, i) => {
          const u = units[i];
          const v = c.v;
          const best = cheapest[v.unit];
          const compare =
            (kinds[v.unit] || 0) >= 2 &&
            u?.per !== null &&
            u?.per !== undefined;
          const isBest = compare && u!.per === best;
          const pct =
            compare && !isBest && best
              ? Math.round(((u!.per! - best) / best) * 100)
              : 0;
          const sale = v.promoPrice && v.price && v.promoPrice < v.price;
          return (
            <Pressy
              key={c.id}
              scale={0.99}
              onPress={() => setEditing(c)}
              style={[styles.card, isBest && styles.cardBest]}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 8,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="body" weight="700" numberOfLines={2}>
                    {v.baseName || v.name || "이름 모름"}
                  </Txt>
                  <Txt v="caption" color={colors.text3} numberOfLines={1}>
                    {[sizeText(v), v.name !== v.baseName ? v.name : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </Txt>
                </View>
                <Pressy
                  hitSlop={10}
                  onPress={() =>
                    setCards((cs) => cs.filter((x) => x.id !== c.id))
                  }
                >
                  <Txt v="label" color={colors.text4}>
                    빼기
                  </Txt>
                </Pressy>
                {isBest && (
                  <View
                    style={[styles.badge, { backgroundColor: colors.primary }]}
                  >
                    <Txt v="tiny" color="#fff">
                      가장 쌈
                    </Txt>
                  </View>
                )}
                {pct > 0 && (
                  <View
                    style={[styles.badge, { backgroundColor: colors.redSoft }]}
                  >
                    <Txt v="tiny" color={colors.red}>
                      {pct}% 비쌈
                    </Txt>
                  </View>
                )}
              </View>

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "baseline",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <Txt v="heading" num>
                  {won(sale ? v.promoPrice : v.price)}
                </Txt>
                {sale && (
                  <Txt
                    v="label"
                    color={colors.text4}
                    style={{ textDecorationLine: "line-through" }}
                  >
                    {won(v.price)}
                  </Txt>
                )}
                {!!v.promo && (
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: colors.orangeSoft },
                    ]}
                  >
                    <Txt v="tiny" color={colors.orange}>
                      {v.promo}
                    </Txt>
                  </View>
                )}
              </View>

              {u && (u.get > 1 || v.pack > 1 || v.unit !== "개") && (
                <View style={styles.unitBox}>
                  {(u.get > 1 || v.pack > 1) && (
                    <Txt v="label" color={colors.text2}>
                      {u.get > 1 ? `${won(u.pay)} 내고 ${u.get}개 → ` : ""}실제{" "}
                      {v.pack > 1 ? "한 묶음" : "개"}당{" "}
                      <Txt v="label" weight="700">
                        {won(u.perPack)}
                      </Txt>
                    </Txt>
                  )}
                  {!!perText(u) && v.unit !== "개" && (
                    <Txt v="label" color={colors.text2}>
                      <Txt
                        v="label"
                        weight="700"
                        color={isBest ? colors.primary : colors.text}
                      >
                        {perText(u)}
                      </Txt>
                    </Txt>
                  )}
                  {v.unit === "개" && v.pack > 1 && (
                    <Txt v="label" weight="700">
                      {perText(u)}
                    </Txt>
                  )}
                  {v.unit !== "개" && !v.size && (
                    <Txt v="caption" color={colors.orange}>
                      용량을 못 읽었어요 · 눌러서 적으면 비교돼요
                    </Txt>
                  )}
                </View>
              )}

              {v.check && (
                <Txt v="caption" color={colors.orange}>
                  🟠 AI끼리 읽은 숫자가 달라요 · 가격표와 맞는지 확인해 주세요
                  (눌러서 고치기)
                </Txt>
              )}
            </Pressy>
          );
        })}

        {!!error && (
          <Txt v="label" color={colors.red}>
            {error}
          </Txt>
        )}
        {cards.length > 0 && (
          <Txt v="caption" color={colors.text4} align="center">
            카드를 누르면 고치거나 뺄 수 있어요 · 찍은 가격은 시트의
            &apos;품목기록&apos; 탭에 쌓여요
          </Txt>
        )}
      </ScrollView>

      <View style={styles.bottom}>
        <Button
          title={
            reading
              ? "가격표 읽는 중…"
              : cards.length
                ? "📷 하나 더 찍기"
                : "📷 가격표 찍기"
          }
          onPress={shoot}
          loading={reading}
        />
      </View>

      <InputSheet
        visible={!!editing}
        title="가격표 고치기"
        desc="용량은 ml·g 숫자로, 행사는 1+1·2+1처럼 적어요"
        submitLabel="고치기"
        fields={
          editing
            ? [
                {
                  key: "name",
                  label: "이름",
                  value: editing.v.baseName || editing.v.name,
                  optional: true,
                },
                {
                  key: "price",
                  label: "판매가 (원)",
                  value: String(editing.v.price ?? ""),
                  numeric: true,
                },
                {
                  key: "promoPrice",
                  label: "할인가 (원)",
                  value: editing.v.promoPrice
                    ? String(editing.v.promoPrice)
                    : "",
                  optional: true,
                  numeric: true,
                },
                {
                  key: "size",
                  label:
                    editing.v.unit === "개"
                      ? "용량 (없으면 비워 두기)"
                      : `한 개 용량 (${editing.v.unit})`,
                  value:
                    editing.v.unit === "개" ? "" : String(editing.v.size ?? ""),
                  optional: true,
                  numeric: true,
                },
                {
                  key: "pack",
                  label: "묶음 개수",
                  value: String(editing.v.pack || 1),
                  numeric: true,
                },
                {
                  key: "promo",
                  label: "행사",
                  value: editing.v.promo,
                  placeholder: "예: 2+1",
                  optional: true,
                },
              ]
            : []
        }
        onClose={() => setEditing(null)}
        onSubmit={async (f) => {
          if (!editing) return;
          const price = num(f.price);
          if (!price) throw new Error("판매가를 숫자로 적어 주세요");
          const promo = f.promo.replace(/\s/g, "");
          if (promo && !/^\d+\+\d+$/.test(promo))
            throw new Error("행사는 1+1, 2+1처럼 적어 주세요");
          const sizeRaw = f.size.trim().toLowerCase();
          let size = num(sizeRaw);
          let unit = editing.v.unit;
          if (size && /[\d.]\s*l$|리터/.test(sizeRaw)) {
            size *= 1000;
            unit = "ml";
          } else if (size && /kg$/.test(sizeRaw)) {
            size *= 1000;
            unit = "g";
          } else if (size && unit === "개")
            unit = /g$/.test(sizeRaw) ? "g" : "ml";
          const v: PriceTagValue = {
            ...editing.v,
            name: f.name || editing.v.name,
            baseName: f.name || editing.v.baseName,
            price,
            promoPrice: num(f.promoPrice),
            size: size ? Math.round(size) : unit === "개" ? 1 : null,
            unit,
            pack: Math.max(1, Math.round(num(f.pack) || 1)),
            promo,
            check: false,
          };
          setCards((cs) =>
            cs.map((c) =>
              c.id === editing.id ? { ...c, v, saved: false } : c,
            ),
          );
        }}
      />

      <Sheet
        visible={!!failed}
        onClose={() => setFailed(null)}
        title="가격표를 읽지 못했어요"
      >
        <View style={{ gap: 10 }}>
          <Txt v="label" color={colors.text3}>
            가격표가 화면에 크게, 숫자가 또렷하게 나오게 다시 찍어 주세요. 계속
            안 되면 AI가 붐비는 중일 수 있어요.
          </Txt>
          {(failed ?? []).map((t, i) => (
            <Txt key={i} v="caption" color={colors.text4}>
              · {t}
            </Txt>
          ))}
          <Button
            title="확인"
            kind="secondary"
            onPress={() => setFailed(null)}
          />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  storeBox: {
    minHeight: 52,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  storeInput: {
    flex: 1,
    fontFamily: font,
    fontSize: 16,
    color: colors.text,
    paddingVertical: 4,
  },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48 },
  card: {
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    padding: 16,
    gap: 8,
    borderWidth: 2,
    borderColor: "transparent",
  },
  cardBest: { borderColor: colors.primary },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  unitBox: {
    backgroundColor: colors.bgGray,
    borderRadius: radius.sm,
    padding: 10,
    gap: 2,
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    paddingBottom: 28,
    backgroundColor: colors.bgGray,
  },
});
