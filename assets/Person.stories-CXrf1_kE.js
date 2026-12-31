import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{t}from"./react-D_lY8FQD.js";import{n,t as r,v as i,y as a}from"./MockProvider-BLsbvtLI.js";import{t as o}from"./jsx-runtime-tLXMZmm6.js";import{n as s,t as c}from"./Person-UfhXWCFN.js";var l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D;function O(){return(O=e((()=>{t(),c(),a(),n(),l=o(),{fn:u}=__STORYBOOK_MODULE_TEST__,d={title:`Components/Person`,component:s,parameters:{layout:`centered`,docs:{description:{component:`Display a person with avatar, text lines, and presence by composing Fluent UI Persona with Microsoft Graph data.

Story organization follows Fluent Persona docs, while Graph-specific stories focus on:
- identity resolution (userId / userPrincipalName / email)
- direct data mode (personDetails)
- Graph photo fetching and initials fallback
- Graph presence mapping through showPresence
- MGT-style line property mapping and render overrides`}}},tags:[`autodocs`],decorators:[e=>{let t=new r({autoSignIn:!0});return l.jsx(i,{provider:t,children:l.jsx(e,{})})}],args:{onUpdated:u()},argTypes:{view:{control:`select`,options:[`avatar`,`oneline`,`twolines`,`threelines`,`fourlines`],description:`Display mode for the person component`,table:{defaultValue:{summary:`oneline`}}},size:{control:`select`,options:[`extra-small`,`small`,`medium`,`large`,`extra-large`,`huge`],description:`Fluent UI Persona size token`,table:{defaultValue:{summary:`medium`}}},textAlignment:{control:`radio`,options:[`start`,`center`],description:`Horizontal alignment of the text`,table:{defaultValue:{summary:`start`}}},textPosition:{control:`radio`,options:[`before`,`after`,`below`],description:`Position of text relative to avatar`,table:{defaultValue:{summary:`after`}}},showPresence:{control:`boolean`,description:`Show presence badge on avatar`,table:{defaultValue:{summary:`false`}}},personCardInteraction:{control:`select`,options:[`none`,`hover`,`click`],description:`Show a details card on hover or click interaction.`,table:{defaultValue:{summary:`none`}}},personCardStrings:{control:!1,description:`Translated texts for the details card. Entries that are left out stay in English.`},personCardLinkTarget:{control:`radio`,options:[`_blank`,`_self`],description:`Where the email and phone links of the details card open. The Teams chat link always opens in a new window.`,table:{defaultValue:{summary:`_blank`}}},onPersonCardAction:{control:!1,description:"Called when users select chat, call or email on the details card. Call `event.preventDefault()` to handle the action yourself instead of opening its link."},presenceOnly:{control:`boolean`,description:`Render PresenceBadge only instead of avatar`,table:{defaultValue:{summary:`false`}}},fetchImage:{control:`boolean`,description:`Fetch user photo from Microsoft Graph`,table:{defaultValue:{summary:`true`}}},userId:{control:`text`,description:`User ID to fetch from Microsoft Graph`},userPrincipalName:{control:`text`,description:`User Principal Name (UPN) to fetch from Microsoft Graph`},email:{control:`text`,description:`Email used as identity fallback to fetch from Microsoft Graph`},personDetails:{control:`object`,description:`Provide person details directly. Graph user data may still be fetched when identifiers (id/UPN/email) are present or required.`},line1Property:{control:`text`,description:`MGT-style property name for line 1. Supports comma-separated fallbacks.`},line2Property:{control:`text`,description:`MGT-style property name for line 2. Supports comma-separated fallbacks.`},line3Property:{control:`text`,description:`MGT-style property name for line 3. Supports comma-separated fallbacks.`},line4Property:{control:`text`,description:`MGT-style property name for line 4. Supports comma-separated fallbacks.`},renderLine1:{control:!1,description:`React render callback for line 1.`},renderLine2:{control:!1,description:`React render callback for line 2.`},renderLine3:{control:!1,description:`React render callback for line 3.`},renderLine4:{control:!1,description:`React render callback for line 4.`}}},f={name:`Default`,args:{userId:`test-user`,view:`oneline`,showPresence:!1,size:`medium`,fetchImage:!0}},p={name:`Avatar Only`,args:{personDetails:{displayName:`Adele Vance`,jobTitle:`Program Manager`,department:`Product`},view:`avatar`,size:`large`,fetchImage:!1,showPresence:!1}},m={name:`Lines`,render:e=>l.jsxs(`div`,{style:{display:`grid`,gap:12},children:[l.jsx(s,{...e,view:`avatar`}),l.jsx(s,{...e,view:`oneline`}),l.jsx(s,{...e,view:`twolines`}),l.jsx(s,{...e,view:`threelines`}),l.jsx(s,{...e,view:`fourlines`})]}),args:{userId:`test-user`,size:`medium`,showPresence:!1}},h={name:`Size`,render:e=>l.jsxs(`div`,{style:{display:`grid`,gap:12},children:[l.jsx(s,{...e,size:`extra-small`}),l.jsx(s,{...e,size:`small`}),l.jsx(s,{...e,size:`medium`}),l.jsx(s,{...e,size:`large`}),l.jsx(s,{...e,size:`extra-large`}),l.jsx(s,{...e,size:`huge`})]}),args:{userId:`test-user`,view:`twolines`,showPresence:!0,size:`medium`}},g={name:`Text Alignment`,render:e=>l.jsxs(`div`,{style:{display:`grid`,gap:12},children:[l.jsx(s,{...e,textAlignment:`start`}),l.jsx(s,{...e,textAlignment:`center`})]}),args:{userId:`test-user`,view:`threelines`,showPresence:!0,size:`large`}},_={name:`Text Position`,render:e=>l.jsxs(`div`,{style:{display:`grid`,gap:12},children:[l.jsx(s,{...e,textPosition:`after`}),l.jsx(s,{...e,textPosition:`before`}),l.jsx(s,{...e,textPosition:`below`,textAlignment:`center`})]}),args:{userId:`test-user`,view:`twolines`,showPresence:!0,size:`medium`}},v={name:`Presence`,render:e=>l.jsxs(`div`,{style:{display:`grid`,gap:12},children:[l.jsx(s,{...e,showPresence:!0}),l.jsx(s,{...e,showPresence:!0,presenceOnly:!0})]}),args:{userId:`test-user`,view:`twolines`,size:`large`}},y={name:`Graph: Direct Data`,args:{personDetails:{displayName:`John Doe`,jobTitle:`Software Engineer`,department:`Engineering`,officeLocation:`Redmond`,mail:`john.doe@contoso.com`},view:`fourlines`,size:`medium`,showPresence:!1}},b={name:`Graph: Line Properties`,args:{userId:`test-user`,view:`threelines`,line1Property:`displayName`,line2Property:`mail,userPrincipalName`,line3Property:`presenceAvailability`,size:`medium`}},x={name:`Graph: Rendered Lines`,args:{personDetails:{displayName:`Megan Bowen`,jobTitle:`CEO`,department:`Leadership`,officeLocation:`Seattle`},view:`fourlines`,renderLine1:({text:e})=>l.jsxs(`span`,{children:[`Name: `,e]}),renderLine2:({text:e})=>l.jsxs(`span`,{children:[`Role: `,e]}),renderLine3:({text:e})=>l.jsxs(`span`,{children:[`Org: `,e]}),renderLine4:({text:e})=>l.jsxs(`span`,{children:[`Location: `,e]}),size:`medium`}},S={name:`Graph: Image Fallback`,args:{userId:`test-user`,view:`twolines`,size:`medium`,fetchImage:!1}},C={name:`Graph: Loading State`,decorators:[e=>{let t=new r({autoSignIn:!1});return l.jsx(i,{provider:t,children:l.jsx(e,{})})}],args:{userId:`test-user`,view:`twolines`,size:`medium`}},w={name:`Graph: Person Card Hover`,args:{userId:`test-user`,view:`twolines`,showPresence:!0,personCardInteraction:`hover`}},T={name:`Graph: Person Card Click`,args:{userId:`test-user`,view:`twolines`,showPresence:!0,personCardInteraction:`click`}},E={name:`Graph: Person Card Translated with Custom Actions`,args:{userId:`test-user`,view:`twolines`,showPresence:!0,personCardInteraction:`hover`,personCardStrings:{chat:`Chatten`,call:`Anrufen`,email:`E-Mail schreiben`,officeLocation:e=>`Büro: ${e}`,showDetails:e=>`Details zu ${e} anzeigen`},onPersonCardAction:u(e=>e.preventDefault())}},D=[`Default`,`AvatarOnly`,`Lines`,`Size`,`TextAlignment`,`TextPosition`,`Presence`,`GraphDirectData`,`GraphLineProperties`,`GraphRenderedLines`,`GraphImageFallback`,`GraphLoadingState`,`GraphPersonCardHover`,`GraphPersonCardClick`,`GraphPersonCardCustomized`],f.parameters={...f.parameters,docs:{...f.parameters?.docs,source:{originalSource:`{
  name: 'Default',
  args: {
    userId: 'test-user',
    view: 'oneline',
    showPresence: false,
    size: 'medium',
    fetchImage: true
  }
}`,...f.parameters?.docs?.source}}},p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  name: 'Avatar Only',
  args: {
    personDetails: {
      displayName: 'Adele Vance',
      jobTitle: 'Program Manager',
      department: 'Product'
    },
    view: 'avatar',
    size: 'large',
    fetchImage: false,
    showPresence: false
  }
}`,...p.parameters?.docs?.source}}},m.parameters={...m.parameters,docs:{...m.parameters?.docs,source:{originalSource:`{
  name: 'Lines',
  render: args => <div style={{
    display: 'grid',
    gap: 12
  }}>
      <Person {...args} view="avatar" />
      <Person {...args} view="oneline" />
      <Person {...args} view="twolines" />
      <Person {...args} view="threelines" />
      <Person {...args} view="fourlines" />
    </div>,
  args: {
    userId: 'test-user',
    size: 'medium',
    showPresence: false
  }
}`,...m.parameters?.docs?.source}}},h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  name: 'Size',
  render: args => <div style={{
    display: 'grid',
    gap: 12
  }}>
      <Person {...args} size="extra-small" />
      <Person {...args} size="small" />
      <Person {...args} size="medium" />
      <Person {...args} size="large" />
      <Person {...args} size="extra-large" />
      <Person {...args} size="huge" />
    </div>,
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    size: 'medium'
  }
}`,...h.parameters?.docs?.source}}},g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  name: 'Text Alignment',
  render: args => <div style={{
    display: 'grid',
    gap: 12
  }}>
      <Person {...args} textAlignment="start" />
      <Person {...args} textAlignment="center" />
    </div>,
  args: {
    userId: 'test-user',
    view: 'threelines',
    showPresence: true,
    size: 'large'
  }
}`,...g.parameters?.docs?.source}}},_.parameters={..._.parameters,docs:{..._.parameters?.docs,source:{originalSource:`{
  name: 'Text Position',
  render: args => <div style={{
    display: 'grid',
    gap: 12
  }}>
      <Person {...args} textPosition="after" />
      <Person {...args} textPosition="before" />
      <Person {...args} textPosition="below" textAlignment="center" />
    </div>,
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    size: 'medium'
  }
}`,..._.parameters?.docs?.source}}},v.parameters={...v.parameters,docs:{...v.parameters?.docs,source:{originalSource:`{
  name: 'Presence',
  render: args => <div style={{
    display: 'grid',
    gap: 12
  }}>
      <Person {...args} showPresence />
      <Person {...args} showPresence presenceOnly />
    </div>,
  args: {
    userId: 'test-user',
    view: 'twolines',
    size: 'large'
  }
}`,...v.parameters?.docs?.source}}},y.parameters={...y.parameters,docs:{...y.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Direct Data',
  args: {
    personDetails: {
      displayName: 'John Doe',
      jobTitle: 'Software Engineer',
      department: 'Engineering',
      officeLocation: 'Redmond',
      mail: 'john.doe@contoso.com'
    },
    view: 'fourlines',
    size: 'medium',
    showPresence: false
  }
}`,...y.parameters?.docs?.source}}},b.parameters={...b.parameters,docs:{...b.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Line Properties',
  args: {
    userId: 'test-user',
    view: 'threelines',
    line1Property: 'displayName',
    line2Property: 'mail,userPrincipalName',
    line3Property: 'presenceAvailability',
    size: 'medium'
  }
}`,...b.parameters?.docs?.source}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Rendered Lines',
  args: {
    personDetails: {
      displayName: 'Megan Bowen',
      jobTitle: 'CEO',
      department: 'Leadership',
      officeLocation: 'Seattle'
    },
    view: 'fourlines',
    renderLine1: ({
      text
    }) => <span>Name: {text}</span>,
    renderLine2: ({
      text
    }) => <span>Role: {text}</span>,
    renderLine3: ({
      text
    }) => <span>Org: {text}</span>,
    renderLine4: ({
      text
    }) => <span>Location: {text}</span>,
    size: 'medium'
  }
}`,...x.parameters?.docs?.source}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Image Fallback',
  args: {
    userId: 'test-user',
    view: 'twolines',
    size: 'medium',
    fetchImage: false
  }
}`,...S.parameters?.docs?.source}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Loading State',
  decorators: [Story => {
    // Use a provider that's not signed in to show loading
    const loadingProvider = new MockProvider({
      autoSignIn: false
    });
    return <GraphProvider provider={loadingProvider}>
          <Story />
        </GraphProvider>;
  }],
  args: {
    userId: 'test-user',
    view: 'twolines',
    size: 'medium'
  }
}`,...C.parameters?.docs?.source}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Person Card Hover',
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    personCardInteraction: 'hover'
  }
}`,...w.parameters?.docs?.source}}},T.parameters={...T.parameters,docs:{...T.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Person Card Click',
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    personCardInteraction: 'click'
  }
}`,...T.parameters?.docs?.source}}},E.parameters={...E.parameters,docs:{...E.parameters?.docs,source:{originalSource:`{
  name: 'Graph: Person Card Translated with Custom Actions',
  args: {
    userId: 'test-user',
    view: 'twolines',
    showPresence: true,
    personCardInteraction: 'hover',
    personCardStrings: {
      chat: 'Chatten',
      call: 'Anrufen',
      email: 'E-Mail schreiben',
      officeLocation: location => \`Büro: \${location}\`,
      showDetails: displayName => \`Details zu \${displayName} anzeigen\`
    },
    // Keeps the links from opening; an app would start the chat or call here
    onPersonCardAction: fn(event => event.preventDefault())
  }
}`,...E.parameters?.docs?.source}}}})))()}O();export{p as AvatarOnly,f as Default,y as GraphDirectData,S as GraphImageFallback,b as GraphLineProperties,C as GraphLoadingState,T as GraphPersonCardClick,E as GraphPersonCardCustomized,w as GraphPersonCardHover,x as GraphRenderedLines,m as Lines,v as Presence,h as Size,g as TextAlignment,_ as TextPosition,D as __namedExportsOrder,d as default};