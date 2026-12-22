/*
 * OS-540 · o aceite da facial do CONVIDADO (sem conta) e a câmera.
 *
 * Três regras mandam aqui:
 *  1) O texto do aceite é o do SERVIDOR (`aceite_facial.texto`), mostrado inteiro
 *     (sem caixa de rolagem que esconda um pedaço), com o link da política quando
 *     ele vem, e a versão dele volta junto com a foto. Esta tela não escreve aceite
 *     próprio. Se a versão mudar com a tela aberta, a caixa desmarca.
 *  2) A câmera só abre DEPOIS de a pessoa marcar a caixa. Sem a caixa, o botão
 *     "Cadastrar a facial" não faz nada além de avisar.
 *  3) A facial nunca é a única porta: "Seguir sem a facial" está sempre na tela,
 *     com o mesmo peso de um botão de verdade, e funciona sem marcar nada.
 *
 * A câmera é a do site (`FacialCaptureFullscreen`): quem envia a foto é o adaptador
 * de `src/lib/convite.ts`, que a entrega para a página mandar à edge `convite`. Nada
 * grava em conta nenhuma. Ela sai com as cores do festival e as palavras do convite
 * pela propriedade `tema` (decisão do dono, 21/12/2026); as outras telas do site, que
 * não passam `tema`, veem a câmera de sempre.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import { ScanFace } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import FacialCaptureFullscreen from '@/components/auth/FacialCaptureFullscreen';
import { clienteDaCameraDoConvite, type AceiteFacialDoConvite } from '@/lib/convite';

interface AceiteFacialConvidadoProps {
  aceite: AceiteFacialDoConvite;
  /** As cores do festival, já conferidas pela página: vestem a tela da câmera. */
  cores: { primaria: string; fundo: string };
  /** Manda a foto (JPEG em data URL) ao servidor, já com o aceite e a versão do texto. */
  enviarFoto: (fotoEmDataUrl: string) => Promise<{ ok: true } | { ok: false; mensagem: string }>;
  /** A foto foi aceita pelo servidor. */
  onCadastrada: () => void;
  /** A pessoa escolheu seguir sem a facial (ou fechou a câmera). */
  onSeguirSemFacial: () => void;
}

const AceiteFacialConvidado = ({ aceite, cores, enviarFoto, onCadastrada, onSeguirSemFacial }: AceiteFacialConvidadoProps) => {
  const idDaCaixa = useId();
  const idDoTexto = useId();
  const [aceitou, setAceitou] = useState(false);
  const [faltouAceite, setFaltouAceite] = useState(false);
  const [cameraAberta, setCameraAberta] = useState(false);

  // O texto mudou no servidor (versão nova): a câmera fecha e a caixa desmarca.
  // Ninguém autoriza um texto que não leu.
  useEffect(() => {
    setAceitou(false);
    setCameraAberta(false);
  }, [aceite.versao]);

  // Um cliente por tela: a câmera guarda a referência enquanto está aberta.
  const cliente = useMemo(() => clienteDaCameraDoConvite(enviarFoto), [enviarFoto]);

  const abrirCamera = () => {
    if (!aceitou) {
      setFaltouAceite(true);
      return;
    }
    setCameraAberta(true);
  };

  return (
    <div className="cv-facial">
      <div className="cv-silhueta" aria-hidden="true">
        <svg viewBox="0 0 120 120" focusable="false">
          <circle cx="60" cy="46" r="20" />
          <path d="M18 120c2-26 20-40 42-40s40 14 42 40z" />
        </svg>
      </div>

      <section className="cv-aceite" aria-labelledby={idDoTexto}>
        <h3 id={idDoTexto} className="cv-rotulo">
          Autorização da facial
        </h3>
        <p className="cv-aceite-texto">{aceite.texto}</p>
        {aceite.politica_url && (
          <a className="cv-aceite-politica" href={aceite.politica_url} target="_blank" rel="noopener noreferrer">
            Política de privacidade
          </a>
        )}
        <label htmlFor={idDaCaixa} className="cv-caixa" data-erro={faltouAceite && !aceitou ? 'sim' : undefined}>
          <Checkbox
            id={idDaCaixa}
            checked={aceitou}
            onCheckedChange={(v) => {
              setAceitou(v === true);
              if (v === true) setFaltouAceite(false);
            }}
            aria-describedby={idDoTexto}
            className="cv-check"
          />
          <span>Li e autorizo o uso da minha facial.</span>
        </label>
        {faltouAceite && !aceitou && (
          <p className="cv-erro" role="alert">
            Marque a autorização para abrir a câmera.
          </p>
        )}
      </section>

      <div className="cv-acoes">
        <Button type="button" size="lg" className="cv-botao" onClick={abrirCamera}>
          <ScanFace aria-hidden="true" />
          Cadastrar a facial
        </Button>
        <Button type="button" size="lg" variant="outline" className="cv-botao-2" onClick={onSeguirSemFacial}>
          Seguir sem a facial
        </Button>
        <p className="cv-nota">Sem a facial, a sua entrada é pelo QR Code.</p>
      </div>

      {cameraAberta && (
        <FacialCaptureFullscreen
          cliente={cliente}
          // A câmera com a cara do festival e as palavras do convite: "facial" em tudo,
          // e "rosto" só na instrução de gesto.
          tema={{
            corPrimaria: cores.primaria,
            corFundo: cores.fundo,
            titulo: 'Sua facial',
            instrucao: 'Posicione o rosto no círculo',
            dica: 'De frente, em um lugar claro',
            enquadrado: 'Pronto, pode tirar a foto',
            sair: 'Seguir sem a facial',
            concluido: 'Facial cadastrada.',
          }}
          onDone={() => {
            setCameraAberta(false);
            onCadastrada();
          }}
          onSkip={() => {
            setCameraAberta(false);
            onSeguirSemFacial();
          }}
        />
      )}
    </div>
  );
};

export default AceiteFacialConvidado;
