"use client"

import type React from "react"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2 } from "lucide-react"

interface MisoApiResponse {
  task_id?: string
  workflow_run_id?: string
  data?: {
    id?: string
    workflow_id?: string
    status?: string
    outputs?: {
      result?: string
    }
    error?: string
    total_steps?: number
    total_tokens?: number
    created_at?: number
    finished_at?: number
    elapsed_time?: number
  }
}

interface ParsedResult {
  role?: string
  question_summary?: {
    who?: string
    when?: string
    where?: string
    what?: string
    how?: string
    why?: string
    intent?: string
  }
  quick_view?: any
  [key: string]: any
}

const formatRegulationText = (jsonString: string): string => {
  try {
    let clauseType = ""
    let cleanJsonString = jsonString

    // Extract clause type prefix
    if (jsonString.startsWith("principle clause{")) {
      clauseType = "적용 문구"
      cleanJsonString = jsonString.substring("principle clause".length)
    } else if (jsonString.startsWith("exception clause{")) {
      clauseType = "예외 문구"
      cleanJsonString = jsonString.substring("exception clause".length)
    }

    // Find complete JSON object by counting braces
    let braceCount = 0
    let endIndex = 0
    for (let i = 0; i < cleanJsonString.length; i++) {
      if (cleanJsonString[i] === "{") braceCount++
      if (cleanJsonString[i] === "}") braceCount--
      if (braceCount === 0 && cleanJsonString[i] === "}") {
        endIndex = i + 1
        break
      }
    }

    if (endIndex > 0) {
      const completeJson = cleanJsonString.substring(0, endIndex)
      const regulationData = JSON.parse(completeJson)

      // Format according to user specification: "principle clause [article_no] [title]: [quote]"
      return `${clauseType} ${regulationData.article_no} ${regulationData.title}: ${regulationData.quote}`
    }

    return jsonString // Return original if parsing fails
  } catch (error) {
    console.error("[v0] 규정 텍스트 포맷팅 오류:", error)
    return jsonString // Return original if parsing fails
  }
}

// Render helpers for structured values (objects/arrays) so JSON doesn't appear raw
function isRegulationClause(obj: any): boolean {
  return (
    obj &&
    typeof obj === "object" &&
    "article_no" in obj &&
    "title" in obj &&
    "quote" in obj
  )
}

function renderRegulationCard(data: any) {
  return (
    <div className="p-3 sm:p-4 bg-white dark:bg-slate-800 rounded-lg border">
      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-2 text-sm sm:text-base break-words">
        {data.article_no} {data.title}
      </div>
      {data.quote && (
        <div className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm leading-relaxed break-words">
          {data.quote}
        </div>
      )}
      {(data.source || data.source_string) && (
        <div className="mt-3 text-[11px] sm:text-xs text-muted-foreground break-words">
          {data.source?.document_name && <span>{data.source.document_name}</span>}
          {data.source?.identifier && <span> · {data.source.identifier}</span>}
          {data.source?.effective_date && <span> · {data.source.effective_date}</span>}
          {data.source?.page && <span> · {data.source.page}</span>}
          {data.source_string && (
            <div className="mt-1">{data.source_string}</div>
          )}
        </div>
      )}
    </div>
  )
}

function renderStructuredValue(value: any): React.ReactNode {
  if (value == null) return null

  if (typeof value === "string") {
    return (
      <span className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm break-words">{value}</span>
    )
  }

  if (Array.isArray(value)) {
    return (
      <div className="space-y-2">
        {value.map((item, index) => (
          <div key={index} className="flex items-start gap-2 sm:gap-3 p-2 bg-white dark:bg-slate-800 rounded-lg">
            <span className="flex-shrink-0 w-4 h-4 sm:w-5 sm:h-5 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-semibold">
              {index + 1}
            </span>
            <div className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs sm:text-sm break-words w-full">
              {typeof item === "string" ? item : renderStructuredValue(item)}
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (typeof value === "object") {
    if (isRegulationClause(value)) {
      return renderRegulationCard(value)
    }

    return (
      <div className="space-y-3">
        {Object.entries(value).map(([subKey, subValue]) => (
          <div key={subKey} className="p-2 sm:p-3 bg-white dark:bg-slate-800 rounded-lg border">
            <div className="flex flex-col gap-2">
              <span className="font-medium text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs uppercase tracking-wide break-words">
                {subKey.replace(/_/g, " ")}
              </span>
              <div className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm leading-relaxed break-words">
                {renderStructuredValue(subValue)}
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return <span className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm">{String(value)}</span>
}

export default function MisoApiPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [response, setResponse] = useState<MisoApiResponse | null>(null)
  const [parsedResult, setParsedResult] = useState<ParsedResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [delegationRules] = useState("2.경상거래 규정  무역, 용역, 이전소득 등 일반적인 외환거래")
  const [keyword] = useState("제3자지급신고")
  const [keyQuestion] = useState(
    '"한국의 기계 수입업체 한빛상사(D사)가 독일 기업 Müller GmbH(E사)로부터 50만 유로 상당의 기계를 수입했습니다. 그런데 E사의 요청에 따라 대금을 네덜란드 소재 금융계좌 FinTrade BV(F사)로 송금하려고 합니다. 이럴 때 신고 절차가 필요한가요?"',
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const endpointUrl = process.env.NEXT_PUBLIC_MISO_ENDPOINT_URL
    const apiKey = process.env.NEXT_PUBLIC_MISO_API_KEY

    if (!endpointUrl || !apiKey) {
      setError("환경변수 NEXT_PUBLIC_MISO_ENDPOINT_URL과 NEXT_PUBLIC_MISO_API_KEY를 설정해주세요.")
      return
    }

    setIsLoading(true)
    setError(null)
    setResponse(null)
    setParsedResult(null)

    const requestBody = {
      inputs: {
        delegation_rules: delegationRules,
        keyword: keyword,
        key_question: keyQuestion,
      },
      mode: "blocking",
      user: "miso-ui-user",
    }

    console.log("[v0] MISO API 요청 시작")
    console.log("[v0] 엔드포인트:", endpointUrl)
    console.log("[v0] 요청 본문:", JSON.stringify(requestBody, null, 2))

    try {
      const response = await fetch(`${endpointUrl}/workflows/run`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      })

      console.log("[v0] 응답 상태:", response.status)
      console.log("[v0] 응답 헤더:", Object.fromEntries(response.headers.entries()))

      if (!response.ok) {
        const errorText = await response.text()
        console.log("[v0] 오류 응답:", errorText)
        throw new Error(`HTTP ${response.status}: ${errorText}`)
      }

      const data = await response.json()
      console.log("[v0] 성공 응답:", JSON.stringify(data, null, 2))

      setResponse(data)

      if (data?.data?.outputs?.result) {
        try {
          const parsed = JSON.parse(data.data.outputs.result)
          setParsedResult(parsed.result || parsed)
        } catch (parseError) {
          console.error("결과 파싱 오류:", parseError)
          setParsedResult({ raw: data.data.outputs.result })
        }
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "알 수 없는 오류가 발생했습니다."
      console.error("[v0] API 호출 오류:", errorMessage)
      setError(errorMessage)
    } finally {
      setIsLoading(false)
      console.log("[v0] MISO API 요청 완료")
    }
  }

  return (
    <div className="container mx-auto p-3 sm:p-6 max-w-7xl">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">MISO API 연동 테스트</h1>
        <p className="text-muted-foreground text-sm sm:text-base">
          외환거래 관련 질의응답을 위한 MISO Workflow API 테스트 인터페이스
        </p>
      </div>

      <div className="space-y-4 sm:space-y-6">
        {/* 입력 폼 */}
        <Card className="w-full">
          <CardHeader className="pb-4 sm:pb-6">
            <CardTitle className="text-lg sm:text-xl">입력 변수</CardTitle>
            <CardDescription className="text-sm">MISO API에 전송할 입력 변수들입니다</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="delegationRules" className="text-sm font-medium">
                    Delegation Rules
                  </Label>
                  <Input id="delegationRules" value={delegationRules} readOnly className="bg-muted text-sm" />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="keyword" className="text-sm font-medium">
                    Keyword
                  </Label>
                  <Input id="keyword" value={keyword} readOnly className="bg-muted text-sm" />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="keyQuestion" className="text-sm font-medium">
                    Key Question
                  </Label>
                  <Textarea id="keyQuestion" value={keyQuestion} readOnly className="bg-muted min-h-[80px] text-sm" />
                </div>
              </div>

              <div className="flex flex-col gap-4 items-start">
                <div className="w-full p-3 bg-blue-50 dark:bg-blue-950 rounded-lg border border-blue-200 dark:border-blue-800">
                  <p className="text-sm text-blue-800 dark:text-blue-200">
                    <strong>환경변수 설정 필요:</strong>
                    <br />• NEXT_PUBLIC_MISO_ENDPOINT_URL
                    <br />• NEXT_PUBLIC_MISO_API_KEY
                  </p>
                </div>

                <Button type="submit" disabled={isLoading} className="w-full sm:w-auto">
                  {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {isLoading ? "API 호출 중..." : "MISO API 호출"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* API 응답 결과 */}
        {(response || error) && (
          <Card className="w-full">
            <CardHeader className="pb-4 sm:pb-6">
              <CardTitle className="text-lg sm:text-xl">API 응답 결과</CardTitle>
              <CardDescription className="text-sm">MISO API로부터 받은 응답을 표시합니다</CardDescription>
            </CardHeader>
            <CardContent>
              {error && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription className="text-sm">{error}</AlertDescription>
                </Alert>
              )}

              {response && (
                <div className="space-y-4">
                  <div className="p-3 sm:p-4 bg-muted rounded-lg">
                    <h3 className="font-semibold mb-2 text-sm sm:text-base">실행 정보</h3>
                    <div className="text-xs sm:text-sm space-y-1">
                      {response.data?.status && (
                        <p>
                          <strong>상태:</strong> <span className="capitalize">{response.data.status}</span>
                        </p>
                      )}
                      {response.data?.total_tokens && (
                        <p>
                          <strong>사용 토큰:</strong> {response.data.total_tokens.toLocaleString()}
                        </p>
                      )}
                      {response.data?.elapsed_time && (
                        <p>
                          <strong>소요 시간:</strong> {response.data.elapsed_time.toFixed(2)}초
                        </p>
                      )}
                      {response.data?.total_steps && (
                        <p>
                          <strong>실행 단계:</strong> {response.data.total_steps}
                        </p>
                      )}
                    </div>
                  </div>

                  {parsedResult && (
                    <div className="space-y-4">
                      {parsedResult.role && (
                        <div className="p-3 sm:p-4 bg-blue-50 dark:bg-blue-950 rounded-lg border border-blue-200 dark:border-blue-800">
                          <h3 className="font-semibold text-blue-900 dark:text-blue-100 mb-2 text-sm sm:text-base">
                            담당자 역할
                          </h3>
                          <p className="text-blue-800 dark:text-blue-200 text-sm sm:text-sm">{parsedResult.role}</p>
                        </div>
                      )}

                      {parsedResult.question_summary && (
                        <div className="p-3 sm:p-4 bg-green-50 dark:bg-green-950 rounded-lg border border-green-200 dark:border-green-800">
                          <h3 className="font-semibold text-green-900 dark:text-green-100 mb-3 text-sm sm:text-base">
                            질문 요약
                          </h3>
                          <div className="grid gap-2 text-xs sm:text-sm">
                            {Object.entries(parsedResult.question_summary).map(([key, value]) => (
                              <div key={key} className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2">
                                <span className="font-medium text-green-800 dark:text-green-200 min-w-fit">
                                  {key === "who"
                                    ? "누가"
                                    : key === "when"
                                      ? "언제"
                                      : key === "where"
                                        ? "어디서"
                                        : key === "what"
                                          ? "무엇을"
                                          : key === "how"
                                            ? "어떻게"
                                            : key === "why"
                                              ? "왜"
                                              : key === "intent"
                                                ? "목적"
                                                : key}
                                  :
                                </span>
                                <span className="text-green-700 dark:text-green-300 break-words">{value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {parsedResult.quick_view && (
                        <div className="p-3 sm:p-4 bg-amber-50 dark:bg-amber-950 rounded-lg border border-amber-200 dark:border-amber-800">
                          <h3 className="font-semibold text-amber-900 dark:text-amber-100 mb-3 text-sm sm:text-base">
                            빠른 답변
                          </h3>
                          <div className="space-y-3">
                            {typeof parsedResult.quick_view === "object" && parsedResult.quick_view !== null ? (
                              <div className="space-y-3">
                                {(() => {
                                  const qv: any = parsedResult.quick_view as any
                                  const normalized = {
                                    ...qv,
                                    reporting_agency: qv.reporting_agency || qv.authority,
                                    summary: qv.summary || qv.summary_lines,
                                  }
                                  return (
                                    <>
                                      {normalized.trade_permissible && (
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 sm:p-3 bg-green-100 dark:bg-green-900 rounded-lg">
                                          <span className="font-semibold text-green-900 dark:text-green-100 text-sm">
                                            거래 가능 여부:
                                          </span>
                                          <span className="text-green-800 dark:text-green-200 text-sm">
                                            {normalized.trade_permissible}
                                          </span>
                                        </div>
                                      )}

                                      {normalized.report_required && (
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 sm:p-3 bg-blue-100 dark:bg-blue-900 rounded-lg">
                                          <span className="font-semibold text-blue-900 dark:text-blue-100 text-sm">
                                            신고 필요 여부:
                                          </span>
                                          <span className="text-blue-800 dark:text-blue-200 text-sm break-words">
                                            {typeof normalized.report_required === "object"
                                              ? `${normalized.report_required.value}${normalized.report_required.clause_no ? ` (근거: ${normalized.report_required.clause_no})` : ""}`
                                              : normalized.report_required}
                                          </span>
                                        </div>
                                      )}

                                      {normalized.reporting_agency && (
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 sm:p-3 bg-purple-100 dark:bg-purple-900 rounded-lg">
                                          <span className="font-semibold text-purple-900 dark:text-purple-100 text-sm">
                                            신고/승인 기관:
                                          </span>
                                          <span className="text-purple-800 dark:text-purple-200 text-sm">
                                            {normalized.reporting_agency}
                                          </span>
                                        </div>
                                      )}

                                      {normalized.summary && (
                                        <div className="p-2 sm:p-3 bg-amber-100 dark:bg-amber-900 rounded-lg">
                                          <h4 className="font-semibold text-amber-900 dark:text-amber-100 mb-2 text-sm">
                                            요약
                                          </h4>
                                          <div className="space-y-2">
                                            {Array.isArray(normalized.summary) ? (
                                              normalized.summary.map((item: any, index: number) => (
                                                <div key={index} className="text-amber-800 dark:text-amber-200 text-xs sm:text-sm">
                                                  {typeof item === "object" ? (
                                                    <div className="break-words">
                                                      <span className="font-medium">① {item.title || item.label || `항목 ${index + 1}`}:</span>
                                                      <span className="ml-2">{item.content || item.description || item.value}</span>
                                                    </div>
                                                  ) : (
                                                    <div className="break-words">① {item}</div>
                                                  )}
                                                </div>
                                              ))
                                            ) : typeof normalized.summary === "string" ? (
                                              normalized.summary.split("\n").map(
                                                (line: string, index: number) =>
                                                  line.trim() && (
                                                    <div key={index} className="text-amber-800 dark:text-amber-200 text-xs sm:text-sm break-words">
                                                      {line.trim()}
                                                    </div>
                                                  ),
                                              )
                                            ) : (
                                              <div className="text-amber-800 dark:text-amber-200 text-xs sm:text-sm break-words">
                                                {JSON.stringify(normalized.summary)}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      )}
                                    </>
                                  )
                                })()}
                              </div>
                            ) : typeof parsedResult.quick_view === "string" ? (
                              <div className="text-xs sm:text-sm text-amber-800 dark:text-amber-200">
                                {parsedResult.quick_view.split("\n").map((line, index) => {
                                  if (
                                    line.includes("거래 가능 여부") ||
                                    line.includes("신고 필요 여부") ||
                                    line.includes("신고/승인 기관")
                                  ) {
                                    const [label, ...valueParts] = line.split(":")
                                    const value = valueParts.join(":").trim()
                                    return (
                                      <div
                                        key={index}
                                        className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2 p-2 bg-amber-100 dark:bg-amber-900 rounded"
                                      >
                                        <span className="font-semibold text-amber-900 dark:text-amber-100 min-w-fit">
                                          {label.trim()}:
                                        </span>
                                        <span className="text-amber-800 dark:text-amber-200 break-words">{value}</span>
                                      </div>
                                    )
                                  } else if (/^[①②③④⑤⑥⑦⑧⑨⑩]/.test(line.trim())) {
                                    return (
                                      <div
                                        key={index}
                                        className="flex items-start gap-2 p-2 bg-amber-100 dark:bg-amber-900 rounded"
                                      >
                                        <span className="font-semibold text-amber-900 dark:text-amber-100 min-w-fit break-words">
                                          {line.trim()}
                                        </span>
                                      </div>
                                    )
                                  } else if (line.trim()) {
                                    return (
                                      <div
                                        key={index}
                                        className="text-amber-800 dark:text-amber-200 leading-relaxed break-words"
                                      >
                                        {line.trim()}
                                      </div>
                                    )
                                  }
                                  return null
                                })}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {Object.entries(parsedResult.quick_view).map(([key, value]) => (
                                  <div key={key} className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2 p-2 bg-amber-100 dark:bg-amber-900 rounded">
                                    <span className="font-semibold text-amber-900 dark:text-amber-100 min-w-fit text-sm">{key}:</span>
                                    <div className="text-amber-800 dark:text-amber-200 text-sm break-words">
                                      {renderStructuredValue(value)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {Object.entries(parsedResult).map(([key, value]) => {
                        if (["role", "question_summary", "quick_view", "raw"].includes(key)) return null

                        const sectionTitles: { [key: string]: string } = {
                          detail_view: "적용 규정",
                          analysis_and_conclusion: "분석 및 결론",
                          validation: "검증 정보",
                          datasets_used: "사용된 데이터셋",
                          additional_info: "추가 정보",
                          references: "참고 자료",
                        }

                        const displayTitle =
                          sectionTitles[key] || key.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())

                        return (
                          <div key={key} className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-900 rounded-lg border">
                            <h3 className="font-semibold mb-3 text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                              {displayTitle}
                            </h3>
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              {typeof value === "string" ? (
                                <div className="space-y-3">
                                  {value.split("\n").map((line, index) => {
                                    const trimmedLine = line.trim()
                                    if (!trimmedLine) return null

                                    if (
                                      trimmedLine.includes('{"article_no"') ||
                                      trimmedLine.includes('"title"') ||
                                      trimmedLine.includes('"quote"') ||
                                      trimmedLine.startsWith("적용 문구{") ||
                                      trimmedLine.startsWith("예외 문구{")
                                    ) {
                                      const formattedText = formatRegulationText(trimmedLine)
                                      console.log("[v0] 포맷된 규정 텍스트:", formattedText)

                                      return (
                                        <div
                                          key={index}
                                          className="p-3 sm:p-4 bg-white dark:bg-slate-800 rounded-lg border-l-4 border-blue-500 shadow-sm mb-4"
                                        >
                                          <div className="text-slate-700 dark:text-slate-300 leading-relaxed text-balance text-xs sm:text-sm break-words">
                                            {formattedText}
                                          </div>
                                        </div>
                                      )
                                    }

                                    const displayLine = trimmedLine
                                      .replace(/적용 문구/gi, "적용 문구")
                                      .replace(/예외 문구/gi, "예외 문구")

                                    if (/^[\d①②③④⑤⑥⑦⑧⑨⑩][.)\s]/.test(displayLine)) {
                                      return (
                                        <div
                                          key={index}
                                          className="p-2 sm:p-3 bg-white dark:bg-slate-800 rounded-lg border-l-4 border-blue-500 shadow-sm"
                                        >
                                          <div className="flex items-start gap-2 sm:gap-3">
                                            <span className="flex-shrink-0 w-5 h-5 sm:w-6 sm:h-6 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded-full flex items-center justify-center text-xs sm:text-sm font-semibold">
                                              {displayLine.match(/^[\d①②③④⑤⑥⑦⑧⑨⑩]/)?.[0]}
                                            </span>
                                            <span className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs sm:text-sm break-words">
                                              {displayLine.replace(/^[\d①②③④⑤⑥⑦⑧⑨⑩][.)\s]*/, "")}
                                            </span>
                                          </div>
                                        </div>
                                      )
                                    } else if (
                                      /^[A-Z가-힣].*:$/.test(displayLine) ||
                                      /^\*\*.*\*\*$/.test(displayLine)
                                    ) {
                                      return (
                                        <div key={index} className="mt-4 mb-2">
                                          <h4 className="font-semibold text-base sm:text-lg text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 pb-1 break-words">
                                            {displayLine.replace(/^\*\*|\*\*$/g, "").replace(/:$/, "")}
                                          </h4>
                                        </div>
                                      )
                                    } else if (/^[-•*]\s/.test(displayLine)) {
                                      return (
                                        <div key={index} className="flex items-start gap-2 ml-2 sm:ml-4">
                                          <span className="text-blue-500 mt-2 text-xs">●</span>
                                          <span className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs sm:text-sm break-words">
                                            {displayLine.replace(/^[-•*]\s/, "")}
                                          </span>
                                        </div>
                                      )
                                    } else if (displayLine.includes(":") && !displayLine.endsWith(":")) {
                                      const [keyPart, ...valueParts] = displayLine.split(":")
                                      const valuePart = valueParts.join(":").trim()
                                      return (
                                        <div key={index} className="p-2 bg-gray-50 dark:bg-gray-800 rounded-lg">
                                          <div className="flex flex-col gap-1">
                                            <span className="font-medium text-slate-800 dark:text-slate-200 text-xs sm:text-sm">
                                              {keyPart.trim()}:
                                            </span>
                                            <span className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm break-words">
                                              {valuePart}
                                            </span>
                                          </div>
                                        </div>
                                      )
                                    } else {
                                      return (
                                        <p
                                          key={index}
                                          className="text-slate-700 dark:text-slate-300 leading-relaxed text-balance text-xs sm:text-sm break-words"
                                        >
                                          {displayLine}
                                        </p>
                                      )
                                    }
                                  })}
                                </div>
                              ) : Array.isArray(value) ? (
                                <div className="space-y-2">
                                  {value.map((item, index) => (
                                    <div
                                      key={index}
                                      className="flex items-start gap-2 sm:gap-3 p-2 bg-white dark:bg-slate-800 rounded-lg"
                                    >
                                      <span className="flex-shrink-0 w-4 h-4 sm:w-5 sm:h-5 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded-full flex items-center justify-center text-xs font-semibold">
                                        {index + 1}
                                      </span>
                                      <span className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs sm:text-sm break-words">
                                        {typeof item === "string" ? item : JSON.stringify(item)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : typeof value === "object" && value !== null ? (
                                key === "detail_view" && value && typeof value === "object" ? (
                                  <div className="space-y-4">
                                    {(value as any).principle_clause && (
                                      <div>
                                        <h4 className="font-semibold text-sm sm:text-base mb-2">principle clause</h4>
                                        {renderRegulationCard((value as any).principle_clause)}
                                      </div>
                                    )}
                                    {(value as any).exception_clause && (
                                      <div>
                                        <h4 className="font-semibold text-sm sm:text-base mb-2">exception clause</h4>
                                        {renderRegulationCard((value as any).exception_clause)}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    {Object.entries(value).map(([subKey, subValue]) => (
                                      <div
                                        key={subKey}
                                        className="p-2 sm:p-3 bg-white dark:bg-slate-800 rounded-lg border"
                                      >
                                        <div className="flex flex-col gap-2">
                                          <span className="font-medium text-slate-800 dark:text-slate-200 text-xs uppercase tracking-wide">
                                            {subKey.replace(/_/g, " ")}
                                          </span>
                                          <div className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs sm:text-sm break-words">
                                            {renderStructuredValue(subValue)}
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )
                              ) : (
                                <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs sm:text-sm break-words">
                                  {String(value)}
                                </p>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {!response && !error && !isLoading && (
                <div className="text-center text-muted-foreground py-8 text-sm">
                  API를 호출하면 결과가 여기에 표시됩니다
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
