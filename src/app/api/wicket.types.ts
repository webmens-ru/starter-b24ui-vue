export interface FenceEdgeOption { width?: number | null; materialIds?: number[]; id: number; name: string; isHorizontal: number | boolean; isVertical: number | boolean; maskFile: string | null }
import type { OrderTotals, ProductRowContext, ProductRowSummary } from './productRows.types'
import type { FillingDrawingMetadata } from './fillingDrawingProfiles'
import type { ParticipantRole, ParticipantRoleField } from '../participantRoles'
import type { FillingMaterialGroup, FillingSide } from '../fillingMaterialGroups'
import type { FillingSideCount } from '../fillingSideCounts'
import type { FillingOrientation } from '../fillingOrientations'
import type { FrameSubtypeCode } from '../frameSubtypes'
import type { GrilleSide } from '../grilleSides'
import type { AdditionalPenMode } from '../../components/wicket/additionalPenModes'

export interface GrilleSideProperties { grilleSideCode?: GrilleSide | null }
export interface GrilleSideProblem { code: 'missing' | 'invalid'; message: string }

export interface FrameSubtypeProperties { frameSubtypeCode?: FrameSubtypeCode | null }
export interface FrameSubtypeProblem { code: 'missing' | 'invalid'; message: string }

export interface FillingOrientationProperties { fillingOrientationCode?: FillingOrientation | null }
export interface FillingOrientationProblem { code: 'missing' | 'invalid'; message: string }

export interface FillingSideCountProperties { fillingSideCount?: FillingSideCount | null }
export interface FillingSideCountProblem { code: 'missing' | 'invalid'; message: string }

export interface FillingGroupProperties {
  materialFacadeGroupCode?: FillingMaterialGroup | null
  materialYardGroupCode?: FillingMaterialGroup | null
}
export type FillingGroupProblems = Partial<Record<FillingSide, { code: string; message: string } | null>>

export type ParticipantRoleProperties = Partial<Record<`${ParticipantRoleField}Code`, ParticipantRole | null>>
export type ParticipantRoleProblems = Partial<Record<ParticipantRoleField, { code: string; message: string } | null>>

export type { ProductRowContext } from './productRows.types'

export interface OpeningOrientation {
  opensOutward: boolean
  hingeSide: 'left' | 'right'
}

export interface OpeningOrientationProblem {
  code: 'invalid' | 'missing' | 'inactive'
  message: string
}

export interface OpeningOption extends OpeningOrientation {
  id: number
  name: string
  pathPhoto: string | null
}

export interface OpeningOptionsResponse {
  options: OpeningOption[]
  problems: Array<{ id: number; message: string }>
}

export interface WicketSavePayload extends ProductRowContext, ParticipantRoleProperties, FillingGroupProperties, FillingSideCountProperties, Omit<FillingOrientationProperties, 'fillingOrientationCode'>, FrameSubtypeProperties, GrilleSideProperties {
  openingNote?: string | null
  customerNetNote?: string | null
  customerSidingNote?: string | null
  customerLockNote?: string | null
  specialLockConfiguration?: 0 | 1 | null
  specialPostsConfiguration?: 0 | 1
  specialPostsNote?: string | null
  lamelConcaveSide?: 'street' | 'yard'
  louverBottomGap?: number | null
  louverTopGap?: number | null
  louverHouseOptionCode?: string | null
  louverLamellaCount?: number | null
  confirmFillingRecalculation?: boolean
  applySharedFenceLaying?: boolean
  /** The form's invalid-selection sentinel is rejected by canonicalizeWicketRootSavePayload before sending. */
  fillingOrientationCode?: FillingOrientation | '' | null
  layingFacadeCode?: 'butt' | 'gap' | null
  facadeButtTrimCode?: FacadeButtTrimCode | null
  yardButtTrimCode?: FacadeButtTrimCode | null
  facadeButtTrimSide?: FacadeButtTrimSide | null
  yardButtTrimSide?: FacadeButtTrimSide | null
  facadeButtTrim?: FacadeButtTrim | null
  yardButtTrim?: FacadeButtTrim | null
  fenceEdgeFacadeId?: number | null
  fenceEdgeYardId?: number | null
  yardTrimCode?: 'none' | 'edge' | null
  layingYardCode?: 'butt' | 'gap' | null
  gapYardMm?: number | null
  numberOfSticksYard?: number | null
  coverStrips?: CoverStripSelection[]

  paintId?: number | null
  paintColorId?: number | null
  /** Compatibility input only; outgoing requests remove this alias. */
  colorShieldId?: number | null
  providesPrimer?: string | null
  /** Null for a customer-provided set; providesLockCode preserves its presence. */
  lockPenMaterialItemId?: number | null
  additionalPenMaterialItemId?: number | null
  additionalPenStreetMaterialItemId?: number | null
  additionalPenYardMaterialItemId?: number | null
  additionalPenSidesConfigured?: number
  additionalPenStreetMode?: AdditionalPenMode | null
  additionalPenYardMode?: AdditionalPenMode | null
  additionalPenStreetNote?: string | null
  additionalPenYardNote?: string | null
  additionalPenStreetId?: number | null
  additionalPenStreetColorId?: number | null
  additionalPenYardId?: number | null
  additionalPenYardColorId?: number | null
  additionalPenStreetMarking?: string
  additionalPenYardMarking?: string
  additionalPenStreetColorName?: string
  additionalPenYardColorName?: string
  lockSetId?: number | null
  providesLock?: string | null
  lockInstaller?: string | null
  calculationName?: never
  clientName?: never
  clientLastName?: never
  clientSurname?: never
  clientPhone?: never
  clientEmail?: never
  clientAddress?: never
  clientComment?: never
  countryCode?: never
  [key: string]: unknown
}

export interface WicketRootMutationResponse {
  fenceEdgeFacadeId?: number | null
  fenceEdgeYardId?: number | null
  /** Models 3 and 6: the saved filling requires review for the current geometry. */
  fillingNeedsRecalculation?: boolean
  fillingFacadeReady?: boolean
  fillingYardReady?: boolean
  yardMaterialCleared?: boolean
  warning?: string | null
  coverStripFrameColor?: CoverStripFrameColor
  coverStrips?: CoverStripSelection[]
  lockVersion: number
}

export interface WicketMainMenuPayload extends ProductRowContext {
  model: string
  productType?: string
}

export interface WicketCalculationPayload {
  orderId: number
  productRowId: number
  modelId: string | number
  companyId?: number | null
  productType?: string
  model?: string
}

export type WicketAccessoryRole = 'lock_component' | 'skud' | 'door_closer' | 'bumper'
export type WicketAccessoryInstallationRole = `${WicketAccessoryRole}_installation`

export interface WicketAccessorySelectionPayload<Role extends WicketAccessoryRole = WicketAccessoryRole> {
  role: Role
  materialItemId: number
  providedByManufacturer: boolean
  installedByManufacturer: boolean
}

export interface WicketAccessoryCompositionContext {
  orderId: number
  productRowId: number
}

export interface WicketAccessoryCompositionPayload extends WicketAccessoryCompositionContext {
  lockVersion: number
  lockComponents: WicketAccessorySelectionPayload<'lock_component'>[]
  skud: WicketAccessorySelectionPayload<'skud'>[]
  doorClosers: WicketAccessorySelectionPayload<'door_closer'>[]
  bumpers: WicketAccessorySelectionPayload<'bumper'>[]
}

type WicketAccessoryProductRowBase = Omit<
  ProductRowSummary,
  | 'productType'
  | 'modelId'
  | 'parentProductRowId'
  | 'materialItemId'
  | 'rowKind'
  | 'relationRole'
  | 'name'
  | 'article'
  | 'unit'
> & {
  modelId: null
  parentProductRowId: number
  materialItemId: number
  name: string
  article: string
  unit: NonNullable<ProductRowSummary['unit']>
}

export type WicketAccessoryProductRow<Role extends WicketAccessoryRole> =
  | (WicketAccessoryProductRowBase & {
    productType: 'material'
    rowKind: 'material'
    relationRole: Role
  })
  | (WicketAccessoryProductRowBase & {
    productType: 'service'
    rowKind: 'service'
    relationRole: `${Role}_installation`
  })

export interface WicketAccessoryCompositionResponse {
  lockVersion: number
  lockComponents: WicketAccessoryProductRow<'lock_component'>[]
  skud: WicketAccessoryProductRow<'skud'>[]
  doorClosers: WicketAccessoryProductRow<'door_closer'>[]
  bumpers: WicketAccessoryProductRow<'bumper'>[]
  orderTotals: OrderTotals
}

export interface SelectItem {
  id: string | number
  name: string
}

export interface PaintColorItem { id: number; name: string; label?: string; hex: string | null; image: string | null }
export interface PaintCategoryItem { id: number; name: string; isFixedColor: boolean; requiresColorNote: boolean; isCustomerSupplied: boolean }
export interface PaintItem {
  id: number
  name: string
  paintCategoryId: number
  paintCategoryName: string
  isFixedColor: boolean
  requiresColorNote: boolean
  isCustomerSupplied: boolean
  paintTypeId: number | null
  paintTypeName: string | null
  thinnerId?: number | null
  consumptionRate: number | null
  /** Reference material cost per m² at normative consumption, excluding work. */
  priceM2?: number | null
  primers: Array<{ id: number; name: string; priceM2?: number | null }>
  colors: PaintColorItem[]
}
/** Historical catalog response, retained only at the API compatibility boundary. */
export interface PaintCategory {
  id: number
  name: string
  isFixedColor: boolean
  requiresColorNote: boolean
  isCustomerSupplied: boolean
  requiresPaintType: boolean
  allowsAnyPrimer: boolean
  quantityCalculationMode: 'consumption' | 'ceilKg'
  costCoefficient: number
}

/** Элемент списка красок. Связь с поведением задаёт paintCategoryId. */
export interface ColorShieldItem extends SelectItem {
  isStandard?: 0 | 1
  paintCategoryName?: string
  paintCategoryId?: number
  isFixedColor?: boolean
  requiresColorNote?: boolean
  isCustomerSupplied?: boolean
  primers?: Array<{ id: number; name: string }>
  colors?: PaintColorItem[]
  paintTypeId: number | null
  paintTypeName: string | null
  consumptionRate: number | null
  hex?: string | null
}

export interface FilterOptionItem {
  id: string
  name: string
}

export interface FilterOptions {
  [key: string]: FilterOptionItem[]
}

export interface FillingAppearanceOptions {
  manufacturers: Array<{ id: number; name: string }>
  colors: Array<{ id: number; name: string; label?: string; hex: string | null; image: string | null }>
}

export interface SidingFilters {
  sidingForm?: string[]
  materials: string[]
  form: string[]
  typeOfCoating: string[]
}

export interface SidingRow extends FillingDrawingMetadata {
  /** Read-only manufacturer inherited from the selected siding type. */
  manufacturerId?: string | number | null
  manufacturerName?: string | null
  /** Физические параметры выбранного типа; масса в кг/пог. м. */
  thickness?: string | number
  weightMp?: string | number
  id: string | number
  sidingTypeId?: number
  sidingTypeMarking?: string | null
  sidingFormCode?: string | null
  sidingFormTitle?: string | null
  typeOfCoatingId?: number
  material: string
  form: string
  typeOfCoating: string
  coatingHex?: string | null
  coatingImage?: string | null
  reliefImage?: string | null
  /** Цена сайдинга за квадратный метр из справочника. */
  priceM2?: string | number
  deliveryTime?: string
  inStock?: string
}

export interface SidingPagination {
  page: number
  pageSize: number
  totalCount: number
  pageCount: number
}

export interface SidingTableResponse {
  table: SidingRow[]
  pagination: SidingPagination
}

export interface ProfnastilFilters {
  profnastilForm?: string[]
  materials:  string[]
  typeOfCoating: string[]
}

export interface ProfnastilRow extends FillingDrawingMetadata {
  materialTitle?: string | null
  profileTypeName?: string | null
  /** Read-only producer inherited through profileTypeId. */
  manufacturerName?: string | null
  profnastilFormCode?: string | null
  profnastilFormTitle?: string | null
  manufacturerId?: number | null
  manufacturer?: string | null
  id: string | number
  profileTypeId?: number
  typeOfCoatingId?: number
  name: string
  material: string
  thickness: string | number
  typeOfCoating: string
  coatingHex?: string | null
  coatingImage?: string | null
  reliefImage?: string | null
  /** camelCase, как в API и в БД dir_filling_profnastil */
  priceM2?: string | number
  weightM2?: string | number
}

export interface ProfnastilTableResponse {
  table: ProfnastilRow[]
  pagination?: SidingPagination
}

export interface ProfnastilFormOption {
  id: string | number
  name: string
}

export interface ProfnastilCoatingOption extends ProfnastilFormOption, FillingDrawingMetadata {
  /** Read-only producer inherited from the profile type. */
  manufacturerId?: number | null
  manufacturerName?: string | null
  id: number
  colorInputMode: 'list' | 'combobox' | 'none'
  isDoubleSided: boolean
  profnastilId: number
  thickness: string | number
  coatingHex: string | null
  coatingImage: string | null
  reliefImage: string | null
}

export interface ProfnastilColorOption extends ProfnastilFormOption {
  label?: string
  id: number
  hex: string | null
  image: string | null
}

export interface ProfnastilFormOptions {
  profiles: ProfnastilFormOption[]
  coatings: ProfnastilCoatingOption[]
  manufacturers: ProfnastilFormOption[]
  colors: ProfnastilColorOption[]
}

export interface ZhalyuziFilters {
  companies:  string[]
  materials:  string[]
  thickness:  string[]
  typeOfCoating: string[]
  colors:     string[]
}

export interface ZhalyuziRow {
  id: string | number
  typeOfCoatingId?: number | null
  company: string
  material: string
  thickness: string | number
  typeOfCoating: string
  color: string
  /** camelCase, как в API и в БД dir_filling_zhalyuzi (цена за единицу) */
  price?: string | number
  weight?: string | number
  deliveryTime?: string
  inStock?: string
}

export interface ZhalyuziTableResponse {
  table: ZhalyuziRow[]
  pagination?: SidingPagination
}

export interface SpFilters {
  companies:     string[]
  materials:     string[]
  thickness:     string[]
  width:         string[]
  typeOfCoating: string[]
  colors:        string[]
}

export interface SpRow {
  id: string | number
  company: string
  material: string
  thickness: string | number
  width: string | number
  typeOfCoating: string
  color: string
  /** camelCase, как в API и в БД dir_filling_sp (цена за м²) */
  priceM2?: string | number
  weightM2?: string | number
  deliveryTime?: string
  inStock?: string
}

export interface SpTableResponse {
  table: SpRow[]
  pagination?: SidingPagination
}

export interface SheetFilters {
  companies:     string[]
  materials:     string[]
  thickness:     string[]
  width:         string[]
  typeOfCoating: string[]
  colors:        string[]
}

export interface SheetRow {
  id: string | number
  company: string
  material: string
  thickness: string | number
  width: string | number
  typeOfCoating: string
  color: string
  /** camelCase, как в API и в БД dir_filling_sheet (цена за м²) */
  priceM2?: string | number
  weightM2?: string | number
  deliveryTime?: string
  inStock?: string
}

export interface SheetTableResponse {
  table: SheetRow[]
  pagination?: SidingPagination
}

export interface FenceFilters {
  profileIds?: string[]
  fenceForm?: string[]
  manufacturers?: string[]
  companies:     string[]
  materials:     string[]
  widthFence:    string[]
  typeOfCoating: string[]
}

export interface FenceRow {
  fenceFormCode?: string | null
  fenceFormName?: string | null
  thickness?: string | number | null
  manufacturerId?: number | null
  manufacturerName?: string | null
  id: string | number
  typeOfCoatingId?: number | null
  company: string
  material: string
  /** Effective width, resolved by the API from the linked profile when present. */
  widthFence: string | number
  profileId?: number | null
  profileMarking?: string | null
  profileWidth?: number | null
  profileImage?: string | null
  minTrimWidth?: number | null
  maxTrimWidth?: number | null
  typeOfCoating: string
  /** camelCase, как в API и в БД dir_filling_fence (цена за единицу) */
  price?: string | number
  weight?: string | number
}

export interface FenceTableResponse {
  table: FenceRow[]
  pagination?: SidingPagination
}

export type FacadeButtTrimCode = 'none' | 'both' | 'single'
export type FacadeButtTrimSide = 'hinge' | 'lock' | 'top' | 'bottom'
export interface FacadeButtTrim {
  mode: FacadeButtTrimCode | 'unavailable'
  widthMm: number | null
  quantity: number
  requiresSide: boolean
}
export interface FenceGapOption {
  buttTrim?: FacadeButtTrim
  yardEdgeTrimAvailable?: boolean
  yardEdgeTrimWidthMm?: number | null
  yardUntrimmedFrameGapMm?: number | null
  id: number
  gapMm: number
  label: string
  quantity: number
}

export interface LamelFilters {
  materialIds?: (string | number)[]
  lamelTypeIds?: (string | number)[]
  companies:     string[]
  materials:     string[]
  width:         string[]
  typeOfCoating: string[]
  colors:        string[]
}

export interface LamelRow {
  concaveSideSelectable?: boolean
  colors?: Array<{ id: string | number; name: string; label: string; notes?: string | null; hex?: string | null; image?: string | null }>
  colorTitles?: string[]
  lamelTypeId?: string | number | null
  lamelTypeName?: string | null
  lamelTypeMarking?: string | null
  manufacturerId?: string | number | null
  reliefImage?: string | null
  reliefAlongMode?: 'stretch' | 'repeat'
  reliefAcrossMode?: 'stretch' | 'repeat'
  workingWidth?: string | number | null
  id: string | number
  company: string
  material: string
  width: string | number
  typeOfCoating: string
  color: string
  /** camelCase, как в API и в БД dir_filling_lamel (цена за единицу) */
  price?: string | number
  weight?: string | number
  deliveryTime?: string
  inStock?: string
}

export interface LamelTableResponse {
  table: LamelRow[]
  pagination?: SidingPagination
}

export interface RecalculateResponse {
  priceDealer: string | number
  priceRetail: string | number
}

/** GET /api/order/saved-price */
export interface OrderSavedPriceResponse {
  hasSavedPrice: boolean
  isActual: boolean
  priceRetail?: string
  priceDealer?: string
  lastCalculatedAt?: number
}

export interface CompanyScopedPayload {
  companyId?: number
}

/** Shared structural metadata; individual filling schemas are not part of this contract. */
export interface WicketStructureProperties {
  baseFrameProfileSize?: 50 | 60
}

/** Ответ get-data: данные расчёта + этапы навигации (для режима редактирования). */
export interface WicketGetDataResponse extends WicketStructureProperties, ParticipantRoleProperties, FillingGroupProperties, FillingSideCountProperties, FillingOrientationProperties, FrameSubtypeProperties, GrilleSideProperties {
  openingNote?: string | null
  customerNetNote?: string | null
  customerSidingNote?: string | null
  customerLockNote?: string | null
  specialLockConfiguration?: 0 | 1 | null
  specialPostsConfiguration?: 0 | 1 | null
  specialPostsNote?: string | null
  readonly lamelConcaveSideSelectable?: boolean
  readonly lamelWorkingWidthFacade?: number | null
  readonly lamelWorkingWidthYard?: number | null
  grilleSideProblem?: GrilleSideProblem | null
  frameSubtypeProblem?: FrameSubtypeProblem | null
  fillingOrientationProblem?: FillingOrientationProblem | null
  fillingSideCountProblem?: FillingSideCountProblem | null
  fillingGroupProblems?: FillingGroupProblems
  participantRoleProblems?: ParticipantRoleProblems
  openingOrientation?: OpeningOrientation | null
  openingOrientationProblem?: OpeningOrientationProblem | null
  visitedPages: string[]
  activePage: string
  /** Null for a customer-provided set; providesLockCode preserves its presence. */
  lockPenMaterialItemId?: number | null
  additionalPenMaterialItemId?: number | null
  additionalPenStreetMaterialItemId?: number | null
  additionalPenYardMaterialItemId?: number | null
  additionalPenSidesConfigured?: number
  additionalPenStreetMode?: AdditionalPenMode | null
  additionalPenYardMode?: AdditionalPenMode | null
  additionalPenStreetNote?: string | null
  additionalPenYardNote?: string | null
  additionalPenStreetId?: number | null
  additionalPenStreetColorId?: number | null
  additionalPenYardId?: number | null
  additionalPenYardColorId?: number | null
  additionalPenStreetMarking?: string
  additionalPenYardMarking?: string
  additionalPenStreetColorName?: string
  additionalPenYardColorName?: string
  lockSetId?: number | null
  providesLock?: string | null
  lockInstaller?: string | null
  paintName?: string
  paintSummaryCategoryName?: string
  colorShieldName?: string
  colorShieldHex?: string | null
  paintSelectionUnavailable?: boolean
  paintSelection?: { isFixedColor: boolean; requiresColorNote: boolean; isPaintAvailable: boolean } | null
  /** Canonical paint/color FKs; colorShieldId is a legacy paint alias. */
  providesPaintCode?: 'manufacturer' | 'customer'
  providesPrimerCode?: 'manufacturer' | 'customer'
  doesPaintingFrameCode?: 'manufacturer' | 'customer'
  paintId?: number | null
  paintColorId?: number | null
  colorShieldId?: number | null
  colorShieldNote?: string
  primerId?: number | null
  providesPrimer?: string | null
  [key: string]: unknown
}

export interface CoverStripFrameColor {
  token: string
  paintId: number | null
  colorId: number | null
  mode: 'unset' | 'fixed' | 'custom'
  colorName: string | null
  note: string | null
}

export interface CoverStripSelection {
  note?: string | null
  frameColorToken?: string | null
  requiresColorConfirmation?: boolean
  materialItemId: number
  parameters: { attributeId: number; colorId: number }[]
}
export interface CoverStripCatalogItem {
  materialItemId: number
  name: string
  article: string
  price: number
  attributes: Record<string, string | number | boolean | null>
  orderParameters: { attributeId: number; code: string; name: string; dataType: string; required: boolean; values: { id: number; label: string; hex?: string | null }[] }[]
}

export interface CoverStripSummary {
  blockCode: 'coverStrips'
  blockName: string
  params: { paramCode: string; name: string; value: string; materialItemId: number; pieceIndex: number; parameters: Record<string, unknown>[] }[]
}
export interface WicketConfigurationResponse extends Record<string, unknown>, WicketStructureProperties {
  fenceEdgeFacadeId?: number | null
  fenceEdgeYardId?: number | null
  fenceEdgeOptions?: FenceEdgeOption[]
  coverStripFrameColor?: CoverStripFrameColor
  coverStrips?: CoverStripSelection[]
  coverStripSummary?: CoverStripSummary | null
}
