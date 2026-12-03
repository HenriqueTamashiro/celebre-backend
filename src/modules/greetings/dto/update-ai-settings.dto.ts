import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { MAX_INSTRUCTIONS_LENGTH, MAX_TONE_LENGTH, MAX_TONES } from '../ai-models';
import { AI_PROVIDER_IDS, MODEL_ID_PATTERN, type AiProvider } from '../ai-providers';
import { GREETING_LENGTHS, type GreetingLength } from '../greeting-writer';

/**
 * Corpo de PATCH /ai-settings. Todos os campos são opcionais: só muda o que vier.
 * Ex.: { "enabled": false } desliga a IA sem mexer no resto.
 * Ex.: { "provider": "openai", "apiKey": "sk-..." } passa a usar a OpenAI com essa chave
 *      (o modelo vira o padrão da OpenAI, porque nenhum veio no corpo).
 */
export class UpdateAiSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** Provedor em uso. Trocar não apaga as chaves dos outros provedores. */
  @IsOptional()
  @IsIn(AI_PROVIDER_IDS, { message: 'Provedor de IA não suportado.' })
  provider?: AiProvider;

  /**
   * ID do modelo no provedor. Aceita os sugeridos pelo painel ou outro digitado pelo admin
   * (os provedores lançam modelos o tempo todo); o botão "Testar" confirma se ele existe.
   */
  @IsOptional()
  @IsString()
  @Matches(MODEL_ID_PATTERN, { message: 'ID de modelo inválido.' })
  model?: string;

  @IsOptional()
  @IsIn(Object.keys(GREETING_LENGTHS), { message: 'Tamanho inválido.' })
  length?: GreetingLength;

  /** Texto vazio apaga as orientações. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INSTRUCTIONS_LENGTH)
  instructions?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe ao menos um tom.' })
  @ArrayMaxSize(MAX_TONES)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(MAX_TONE_LENGTH, { each: true })
  tones?: string[];

  /**
   * De qual provedor são apiKey/removeApiKey. Sem ele, do `provider` do corpo ou, se não
   * vier, do provedor em uso. Permite cadastrar a chave de outro provedor antes de trocar.
   */
  @IsOptional()
  @IsIn(AI_PROVIDER_IDS, { message: 'Provedor de IA não suportado.' })
  keyProvider?: AiProvider;

  /**
   * Nova chave. Nunca é devolvida pela API depois de salva. Aceita o texto como foi colado
   * (ex.: "api-key: abc..." ou "Bearer sk-..."): o service tira o rótulo com cleanApiKey
   * e só então confere o formato.
   */
  @IsOptional()
  @IsString()
  @MaxLength(400)
  apiKey?: string;

  /**
   * Só no Azure OpenAI: o endereço do recurso (portal do Azure → Chaves e Ponto de
   * Extremidade). Vai junto com a apiKey ou sozinho, para corrigir só o endereço.
   * O service confere se é https e de um domínio do Azure.
   */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  endpoint?: string;

  /** true: apaga a chave do painel daquele provedor (volta a valer a do .env, se houver). */
  @IsOptional()
  @IsBoolean()
  removeApiKey?: boolean;
}
